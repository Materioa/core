<script lang="ts">
	import { page } from "$app/stores";
	import MarketPage from "$lib/components/MarketPage.svelte";

	let initialProduct = $derived(
		$page.url.searchParams.get("platform") === "android" ? ("android" as const) : ("desktop" as const)
	);
</script>

<MarketPage basePath="/market" {initialProduct} />
