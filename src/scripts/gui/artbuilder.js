let size = 0;
let quality = 0;
let mask = null;

onmessage = function(event) {
	let data = event.data;
	if (!data || !data.type) {
		postMessage(setData(data, "error", null, "Invalid message format received"));
		return;
	}
	if (data.type === "CONFIG") {
		size = data.size || 0;
		quality = data.quality || 0;
		mask = data.mask || null;
		return;
	}
	if (data.type === "PROCESS") {
		if (!data.handle || size === 0) {
			postMessage(setData(data, "error", null, "Configuration not loaded or invalid handle"));
			return;
		}
		data = processArt(data);
		postMessage(data);
	}
};

function processArt(data) {
	let src_img = null;
	let rsz_img = null;
	try {
		src_img = utils.GetAlbumArtV2(data.handle);
		if (!src_img) {
			return setData(data, "failed", null, "Could not retrieve source image");
		}
		rsz_img = src_img.Resize(size, size, quality);
		src_img = null;
		if (!rsz_img) {
			return setData(data, "error", null, "Resizing failed");
		}
		if (mask) {
			rsz_img.ApplyMask(mask);
			if (!rsz_img) {
				return setData(data, "error", null, "Masking failed");
			}
		}
		return setData(data, "success", rsz_img, null);
	} catch (e) {
		return setData(data, "error", null, e.message);
	}
}

function setData(d, s, i, e) {
	d.status = s;
	d.imageData = i;
	d.error = e;
	return d;
}

