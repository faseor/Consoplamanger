class Sequencer {
	get is_exec() { return false; }
	constructor() {}
	start() {}
	stop() {}
}

function Walker(action) {
	let step = 0;
	let stoper = 0;

	class Self extends Sequencer {
		get is_exec() { return !!stoper; }
		constructor() {
			super();
		}
		start(steps, duration) {
			debug.ASSERT(!stoper, "Animation is already start");
			duration *= 1000;
			step = 0;
			stoper = setInterval(() => {
				action(step);
				step++;
				if (step >= steps) {
					step = 0;
				}
				util.repaint();
			}, Math.round(duration / steps));
		}
		stop() {
			debug.ASSERT(stoper, "No animation to stop");
			stoper = clearInterval(stoper);
			return step;
		}
	}
	return new Self();
}

class Animator extends Sequencer {
	get is_exec() { return !!this._stoper; }
	constructor(fps) {
		super();
		this._stoper = null;
		this._init_time = 0;
		this._last_time = 0;
		this._duration_time = 0;
		this._fps = fps;
		this._coefficient = 0;
	}

	start(action, new_duration) {
		debug.ASSERT(!this._stoper, "Animation is already start");
		this._duration_time = Math.round(new_duration * 1000);
		this._init_time = Date.now();
		this._last_time = this._init_time;
		this._stoper = setInterval(() => {
			this._last_time = Date.now();
			let elapsed_time = this._last_time - this._init_time;
			this._coefficient = elapsed_time / this._duration_time;
			action(util.limit(0, this._coefficient, 1));
			util.repaint();
			if (elapsed_time >= this._duration_time) {
				this._stoper = clearInterval(this._stoper);
			}
		}, Math.round(1000 / this._fps));
	}

	/**
	 * Бесконечный цикл анимации с передачей дельты времени dt (в секундах).
	 * Останавливается вызовом this.stop() изнутри или снаружи.
	 * @param {function(number): void} tick_action
	 */
	startLoop(tick_action) {
		debug.ASSERT(!this._stoper, "Animation is already start");
		this._init_time = Date.now();
		this._last_time = this._init_time;
		this._stoper = setInterval(() => {
			const now = Date.now();
			// Ограничиваем dt сверху (например, 0.05 сек = 20 FPS),
			// чтобы при фризе UI пружина не сделала гигантский скачок
			const dt = Math.min((now - this._last_time) / 1000, 0.05);
			this._last_time = now;
			if (dt > 0) {
				tick_action(dt);
				util.repaint();
			}
		}, Math.round(1000 / this._fps));
	}

	restart(reinit_time, new_duration) {
		debug.ASSERT(this._stoper, "No animation to restart");
		this._duration_time = new_duration * 1000;
		if (reinit_time) {
			this._init_time = Date.now();
		}
	}

	stop() {
		debug.ASSERT(this._stoper, "No animation to stop");
		this._stoper = clearInterval(this._stoper);
	}

	static fabricateTimingFunction(type, ...args) {
		switch (type) {
			case Animator.TYPE_CUBIC: {
				const point1 = 0, point2 = 0, point3 = 1, point4 = 1;
				const ratio1 = 1, ratio4 = 1;
				const [ ratio2, ratio3 ] = [ ...args ];
				return (coef) => {
					const coef1 = ratio1 * Math.pow(1 - coef, 3);
					const coef2 = ratio2 * 3 * Math.pow(1 - coef, 2) * coef;
					const coef3 = ratio3 * 3 * (1 - coef) * Math.pow(coef, 2);
					const coef4 = ratio4 * Math.pow(coef, 3);
					return (coef1 * point1 + coef2 * point2 + coef3 * point3 + coef4 * point4) / (coef1 + coef2 + coef3 + coef4);
				};
			}
			case Animator.TYPE_QUADRATIC:
				return (coef) => {
					let point0 = 0, point2 = 1;
					let [ point1 ] = [ ...args ];
					return Math.pow(1 - coef, 2) * point0 +
						2 * (1 - coef) * coef * point1 +
						Math.pow(coef, 2) * point2;
				};
			case Animator.TYPE_LINEAR:
			case Animator.TYPE_DEFAULT:
			default:
				return (coef) => coef;
		}
	}
}
Animator.TYPE_DEFAULT = 0;
Animator.TYPE_LINEAR = 0;
Animator.TYPE_QUADRATIC = 1;
Animator.TYPE_CUBIC = 2;

function SmoothScroller(action_function, usr, cfg) {
	// Частота пружины (omega). Чем больше значение, тем быстрее и жёстче скролл.
	// Оптимальный диапазон для UI-списков: 14..22 (можно вынести в cfg.getSmoothScrollParams())
	const SCROLL_PARAMS = cfg.getSmoothScrollParams();
	const OMEGA = (SCROLL_PARAMS && SCROLL_PARAMS.omega) ? SCROLL_PARAMS.omega : 18.0;
	const EPSILON_POS = 0.25; // Порог остановки по расстоянию (пиксели)
	const EPSILON_VEL = 1.0;  // Порог остановки по скорости (пиксели/сек)

	let current_pos = 0;
	let target_pos = 0;
	let velocity = 0;

	class Self extends Animator {
		constructor() {
			super(usr.getFPS());
		}

		/**
		 * Универсальный метод запуска или обновления цели прокрутки.
		 * @param {number} new_pos - Новая целевая позиция.
		 * @param {number} [init_pos] - Текущая позиция (нужна, если скролл ещё не запущен).
		 */
		scrollTo(new_pos, init_pos) {
			target_pos = new_pos;
			if (!this.is_exec) {
				if (init_pos !== undefined) {
					current_pos = init_pos;
				}
				if (Math.abs(target_pos - current_pos) < EPSILON_POS) {
					current_pos = target_pos;
					action_function(current_pos);
					return;
				}
				velocity = 0;
				super.startLoop((dt) => this._step(dt));
			}
		}

		// Совместимость с текущим вызовом в Playlistframe.js
		start(old_pos, new_pos) {
			this.scrollTo(new_pos, old_pos);
		}

		// Совместимость с текущим вызовом в Playlistframe.js
		restart(cur_pos, new_pos) {
			// Синхронизируем current_pos на случай, если позиция была изменена извне
			if (!this.is_exec) {
				current_pos = cur_pos;
			}
			this.scrollTo(new_pos, cur_pos);
		}

		stop(is_applied_pos) {
			if (this.is_exec) {
				super.stop();
			}
			velocity = 0;
			if (is_applied_pos) {
				current_pos = target_pos;
				action_function(current_pos);
			}
		}

		_step(dt) {
			const delta = current_pos - target_pos;
			const exp = Math.exp(-OMEGA * dt);
			const temp = (velocity + OMEGA * delta) * dt;

			const next_delta = (delta + temp) * exp;
			velocity = (velocity - OMEGA * temp) * exp;
			current_pos = target_pos + next_delta;

			// Условие завершения: пружина практически достигла цели и погасила скорость
			if (Math.abs(next_delta) < EPSILON_POS && Math.abs(velocity) < EPSILON_VEL) {
				current_pos = target_pos;
				velocity = 0;
				super.stop();
			}

			action_function(current_pos);
		}
	}

	return new Self();
}
