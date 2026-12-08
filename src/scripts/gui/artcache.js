/*
Класс ArtsCache обеспечивает управление кэшем обложек альбомов, а также по требованию предоставляет либо обложку по умолчанию, либо найденную обложку из файла трека. В основе работы - массив L1, который представляет из себя четыре атласа обложек, а также вспомогательную информацию для каждого атласа. ArtsCache не загружает обложку для каждого трека - вместо этого, через объект `evalutor_unique_id`, он вычисляет уникальный ключ для альбома трека и если обложка для альбома уже загруженна, возвращает обложку для вычисленного ключа.
ArtsCache также принудительно обновляет внешний порядковый список треков.
Параметры:
evalutor_unique_id = объект для вычисления уникального id для альбома. Если альбома нет, возращает результат в формате `[%artist% -] $meta(title)`.
default_art = объект с полями { img, x, y, w, h }. Обложка по-умолчанию.
imgs = вспомогательный объект для работы с изображениями.
*/
function ArtsCache(evalutor_unique_id, default_art, imgs) {

	const SIZE_ART = default_art.img.Width; // Размер одной обложки (всегда квадрат). Типичный размер - 48 пикселей.
	const C_W = Math.floor(2048 / SIZE_ART) * SIZE_ART; // Актуальный размер атласа. Не должен быть больше 2048 пикселей.
	const C_H = C_W; // Если вдруг я захочу изменить размер атласа.

	let compositions = null; // Внешний порядковый список треков в плейлисте. Обновляется при смене плейлиста (или при сортировке) внешним объектом.
	let applied_positions = null; // Словарь для обновления порядкового списка. Формат: id - Array
	let default_arts_cache = null; // Словарь который хранит альбомы, для которых не была найдена обложка. Формат: id - true
	let load_queue = null; // Очередь загрузки обложек альбомов, чтобы Воркер не захлебнулся.
	let img_reader = null; // Воркер загрузки и ресайзинга обложек альбомов. Также применяет маску изображения, если маска передана во время первичной инициализации.
	let L1 = null; // Первичный (главный) кэш.
	let cur_cache = 0; // Указатель на текущий атлас.

	class Self {
		constructor() {
			applied_positions = new Map();
			default_arts_cache = new Map();
			load_queue = new Array();
			img_reader = new Worker({ file: "scripts/gui/artbuilder.js" });
			/*
			Создаем кэш.
			Третий атлас назначается текущим.
			Первый атлас - запасной.
			Второй атлас должен быть готов в любой момент стать текущим.
			Четвертый атлас - опережающий.
			*/
			L1 = new Array();
			for (let i = 0; i < 4; i++) {
				L1.push({
					ids: new Map(), // Словарь id
					last: {x: 0, y: 0}, // Последняя записанная позиция в атласе.
					cache: gdi.CreateImage(C_W, C_H), // Атлас обложек
				});
			}
			cur_cache = 2;
			/*
			Первичная инициализация Воркера, где ему передается нужный размер для обложки, маска, и качество ресайзинга.
			*/
			imgs.configurateImageReader(img_reader);
		}
		/*
		Задает внешний список.
		Очищает обновление для внешнего списка, по причине не актуальности.
		*/
		setCompositions(a) {
			compositions = a;
			applied_positions.clear();
		}
		/*
		Вычисляет id, проверяет наличие готовой обложки в словаре по умолчанию или в кэше. Если обложки нет:
		+ Отправляет запрос к Воркеру, если id ни разу не встречался.
		+ Обновлет список для внешнего применения если задача для Воркера уже в очереди.
		Вызов метода всегда должен возращать какое-то изображение, даже если наличие обложки у трека неизвестно.
		*/
		getArt(handle, position) {
			const id = evalutor_unique_id.EvalWithMetadb(handle)
			if (default_arts_cache.has(id)) return default_art;
			let art = getCachedArt(id);
			if (art) return art;
			if (applied_positions.has(id)) {
				applied_positions.get(id).push(position);
			} else {
				let tmp = new Array();
				tmp.push(position);
				applied_positions.set(id, tmp);
				addToQueue(handle, id);
			}
			return default_art;
		}
		/*
		Возращает объект { img, x, y, w, h } где:
		img - атлас обложек
		x и y - позиция нужной обложки в атласе
		w и h - размеры обложки
		*/
		getCachedArt(id) {
			for (let cache in L1) {
				if (cache.ids.has(id)) {
					let tmp = cache.ids.get(id);
					return {
						img: cache.cache,
						x: tmp.x, y: tmp.y, w: size_art, h: size_art
					}
				}
			}
			return null;
		}
		/*
		Добавляет загрузку обложки в очередь Воркера. Если очередь пуста, также запускает Воркер.
		*/
		addToQueue(h, i) {
			let tmp = {handle: h, id: i};
			if (load_queue.length > 0) {
				load_queue.push(tmp);
			} else {
				load_queue.push(tmp);
				img_reader.postMessage(tmp);
			}
		}
	}

	/*
	Главная функция загрузки и управления кэшем.
	Пока не реализована.
	*/
	function cacheStore(event) {
		let img = null;
		const id = event.data.id;
		if (!event.data.result) {
			default_arts_cache.set(id, true);
			img = default_art;
		} else {
			img = event.data.img;

		}
		let positions = applied_positions.get(id);
		for (let pos in positions) {
			compositions[pos] = img;
		}
		load_queue.shift();
	}

	/*
	Подготовка для использования.
	*/
	self = new Self();
	img_reader.onmessage = cacheStore;
	return self;
}