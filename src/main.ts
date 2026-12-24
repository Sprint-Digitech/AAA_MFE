// z146: marks this window as the Fovestta shell so a nested copy (module URL serving the shell) can detect it.
(window as any).__fvShell = true;

// Coming back from single sign-on (#/login?sso_code=… or ?sso_error=…): grab the result before Angular starts.
// On the login page, early unauthenticated API calls can 401 → logout → navigate('/login'), which drops the query
// string before the lazily loaded login screen gets to read it. LoginComponent reads window.__fvSsoReturn instead.
try {
	const hash = window.location.hash || '';
	const q = hash.includes('?') ? new URLSearchParams(hash.slice(hash.indexOf('?') + 1)) : null;
	const code = q?.get('sso_code');
	const error = q?.get('sso_error');
	if (code || error) {
		// A page global, not sessionStorage: the early logout calls sessionStorage.clear().
		(window as any).__fvSsoReturn = { code, error };
		window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + '#/login');
	}
} catch { /* never block startup */ }

// z147: a module folder (e.g. /ALMS/dist/) that wrongly holds a copy of this shell would boot the whole app inside
// the real shell's frame: GetCompany, menus and every pending-count call again, then frame itself, endlessly.
// Refuse to boot when framed by a shell from a path that is not a shell base. /Auth/dist may legitimately be framed.
function fvMisdeployedInShell(): boolean {
	try {
		if (window.parent === window) return false;
		const path = (window.location.pathname || '').toLowerCase();
		if (path.startsWith('/auth/dist') || path.startsWith('/gateway/dist')) return false;
		let w: Window = window.parent;
		for (let i = 0; i < 10; i++) {
			if ((w as any).__fvShell) return true;
			if (w.parent === w) break;
			w = w.parent;
		}
	} catch { /* cross-origin parent: not our shell */ }
	return false;
}

if (fvMisdeployedInShell()) {
	console.error('[Fovestta] This module folder serves the main app, not the module. Re-deploy the module\'s dist zip:', window.location.pathname);
	try { window.parent.postMessage({ type: 'FV_NESTED_SHELL', mfeBaseUrl: window.location.pathname }, '*'); } catch { /* ignore */ }
	document.body.innerHTML = '<div style="font:14px sans-serif;padding:24px;color:#b91c1c">This screen\'s module is deployed incorrectly on the server (the folder holds the main app). Please contact your administrator.</div>';
} else {
	import('./bootstrap')
		.catch(err => console.error(err));
}
