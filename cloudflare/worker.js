// Serve the existing public R2 objects with a default document at the site root.
export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		const key = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
		if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
		const object = await env.BUCKET.get(key);
		if (!object) return new Response('Not found', { status: 404 });
		const headers = new Headers();
		object.writeHttpMetadata(headers);
		headers.set('etag', object.httpEtag);
		return new Response(request.method === 'HEAD' ? null : object.body, { headers });
	},
};
