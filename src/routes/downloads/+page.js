import { redirect } from "@sveltejs/kit";

export function load({ url }) {
	const app = url.searchParams.get("app");
	if (app === "desktop") {
		throw redirect(302, "/market/apps/details?id=com.materio.app&platform=windows");
	}
	if (app === "android") {
		throw redirect(302, "/market/apps/details?id=com.materio.app&platform=android");
	}
	if (app === "extension") {
		throw redirect(302, "/market/extension/details/dgpiabmmhalnbgadnlkimhjgllaannld");
	}
	throw redirect(302, "/market");
}
