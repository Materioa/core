<script lang="ts">
	import { onMount } from "svelte";
	import { goto } from "$app/navigation";
	import MainApp from "$lib/components/MainApp.svelte";

	let showOfflineDownloads = false;

	onMount(() => {
		const params = new URLSearchParams(window.location.search);
		const app = params.get("app");
		const isNativeApp =
			Boolean((window as any).__TAURI_INTERNALS__ || (window as any).__TAURI__) ||
			Boolean((window as any).Capacitor?.isNativePlatform?.()) ||
			window.location.protocol === "tauri:" ||
			window.location.protocol === "capacitor:";

		if (isNativeApp && !app) {
			showOfflineDownloads = true;
			return;
		}
		if (app === "desktop") {
			goto("/market/apps/details?id=com.materio.app&platform=windows", { replaceState: true });
		} else if (app === "android") {
			goto("/market/apps/details?id=com.materio.app&platform=android", { replaceState: true });
		} else if (app === "extension") {
			goto("/market/extension/details/dgpiabmmhalnbgadnlkimhjgllaannld", { replaceState: true });
		} else {
			goto("/market", { replaceState: true });
		}
	});
</script>

{#if showOfflineDownloads}
	<MainApp initialTab="downloads" />
{/if}
