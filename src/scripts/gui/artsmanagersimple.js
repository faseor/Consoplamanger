function ArtsManagerSimple(evalutor_unique_id, default_art, imgs, evalutor_art_text_abreviation) {

	let handles = null;
	let arts = null;
	let symbols = null;
	let albums = null;
	let fonds = null;
	let defaults = null;
	let cur_playlist_index = -1

	class Self {

		constructor() {
			const raw_fonds = imgs.getArtsFonds();
			fonds = new Array();
			albums = new Map();
			if (raw_fonds && raw_fonds.length) {
				for (let i = 0; i < raw_fonds.length; i++) {
					fonds.push(imgs.assignArt(raw_fonds[i], 0, 0));
				}
			}
			defaults = new Map();
			defaults.set(null, [ default_art, "" ]);
			defaults.set("", [ default_art, "" ]);
		}

		load(playlist_index) {
			cur_playlist_index = playlist_index;
			if (playlist_index > -1) {
				handles = plman.GetPlaylistItems(playlist_index);
			} else {
				handles = null;
			}
			arts = new Array();
			symbols = new Array();
		}

		art(position, is_in_animscrolling) {
			if (!handles || position < 0 || position >= handles.Count) {
				return [ default_art ];
			}
			if (arts[position]) {
				return [ arts[position], symbols[position] ];
			}
			const id = evalutor_unique_id.EvalWithMetadb(handles[position]);
			if (albums.has(id)) {
				[ arts[position], symbols[position] ] = [ ...albums.get(id) ];
			} else {
				const fond = fonds.random_except_sequence;
				const txt = evalutor_art_text_abreviation.EvalWithMetadb(handles[position]).trim();
				[ arts[position], symbols[position] ] = [ fond, txt ];
				albums.set(id, [ fond, txt])
			}
			return [ arts[position], symbols[position] ];
		}

		shift(start, delta) {
			arts = new Array();
			symbols = new Array();
			handles = plman.GetPlaylistItems(cur_playlist_index);
		}
	}

	const self = new Self();
	return self;
}