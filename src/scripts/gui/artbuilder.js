let size = 0;
let quality = 0;
let mask = null;

onmessage = function(event) {
	if (event.data.init) {
		size = event.data.size;
		quality = event.data.quality;
		mask = event.data.mask;
	} else if (event.data.handle) {
		const handle = event.data.handle;
		let img = utils.GetAlbumArtV2(handle, 0, true);
		if (img) {
			img = img.Resize(size, size, quality);
			if (mask) {
				img.ApplyMask(mask);
			}
			postMessage({
				result: true,
				img: img,
				id: event.data.id
			});
		} else {
			postMessage({
				result: false,
				id: event.data.id
			});
		}
	} else {
		postMessage({
			result: false
		});
	}
}