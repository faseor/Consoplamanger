/*
Файл для работы Воркера. Загружает обложку альбома в отдельном потоке.
*/

// Глобальные переменные для хранения настроек, установленных ArtsManager.
let size = 0; // Целевой размер обложки
let quality = 0; // Качество ресайзинга
let mask = null; // Опциональная маска, применяемая на отмасштабированном изображении.

/**
 * Выполняет полную обработку изображения: загрузка -> ресайз -> маскирование.
 * @param {FbMetadbHandle} handle - Источник метаданных.
 * @param {string} id - Уникальный ключ.
 * @param {number} target_cache - Целевой индекс атласа.
 * @returns {{status: string, id: string, target_cache: number, imageData: Object|null}} Результат обработки.
 */
function processArt(handle) {
	let src_img = null;
	let rsz_img = null;
	try {
		src_img = utils.GetAlbumArtV2(handle);
		if (!src_img) {
				return { status: "failed", imageData: null, error: "Could not retrieve source image." };
		}
		rsz_img = src_img.Resize(size, size, quality);
		src_img = null;
		if (!rsz_img) {
			return { status: "error", imageData: null, error: "Resizing failed." };
		}
		if (mask) {
			rsz_img.ApplyMask(mask);
			if (!img) {
				return { status: "error", imageData: null, error: "Masking failed." };
			}
		}
		return {
			status: "success",
			imageData: rsz_img
		};
	} catch (e) {
		console.log("ArtBuilder Worker Error:", e.message);
		return { status: "error", imageData: null, error: e.message };
	}
}

onmessage = function(event) {
	const data = event.data;
	if (!data || !data.type) {
		postMessage({ status: "error", message: "Invalid message format received." });
		return;
	}
	if (data.type === "CONFIG") {
		size = data.size || 0;
		quality = data.quality || 0;
		mask = data.mask || null;
		return;
	}
	if (data.type === "PROCESS") {
		const { handle, id, target_cache } = data;
		if (!handle || size === 0) {
			postMessage({
				status: "error",
				id: id, target_cache: target_cache,
				error: "Configuration not loaded or invalid handle."
			});
			return;
		}
		const result = processArt(handle, id, target_cache);
		result.epoch = data.epoch;
		result.id = data.id;
		result.target_cache = data.target_cache;
		postMessage(result);
	}
};
