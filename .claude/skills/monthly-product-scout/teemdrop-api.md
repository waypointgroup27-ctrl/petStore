# TeemDrop seller API (as used on 13 December 2026)

This runs inside the signed-in `seller.teemdrop.com` tab with `preview_evaluate`. It's TeemDrop's own internal
API, not a public one, so it may change. If a call fails, open the product page and watch the XHRs again.

Never return, log or write the token. Keep it inside the page.

```js
// Headers: build once inside the page, never return them
window.__H = {
  "Content-Type": "application/json",
  Authorization: "Bearer " + localStorage.getItem("token"),
  lang: "en",
};
const post = (u, b) =>
  fetch(u, { method: "POST", headers: window.__H, body: JSON.stringify(b) }).then((r) => r.json());

// Search (30 a page)
await post("/gateway/product/productSeach/searchProduct", {
  pageNum: 1, pageSize: 30, categoryId: "", searchKeyword: "cat water fountain",
  isPod: 0, searchImage: "", goodsSource: "",
});
// → data.data[]: id, spu, nameEn, productPrice ("15.53-28.75"), image, images[]

// Detail
const d = (await post("/gateway/product/productSeach/getProductDetail", { id })).data;
// d.variantList[]: id (skuId), sku, valueList[], variantPrice (USD), packWeight (g),
//   length/width/height (in MM), logisticsAttrKey[] (e.g. "182" = has a battery), image
// d.materialEn, d.categoryNameEn, d.images, d.videoUrl, d.descriptionEn (often blank)

// UK shipping quote for one variant (dimensions in CM: divide the mm values by 10)
await post("/gateway/logistics/estimate/route/price-range", {
  countryCode: "GB",
  declareInfo: { declareAmount: v.variantPrice },
  weight: +v.packWeight,
  length: +v.length / 10, width: +v.width / 10, height: +v.height / 10,
  itemLimitList: (v.logisticsAttrKey || []).map((k) => ({ limitPid: k })),
  skuIdList: [v.id],
  variantInfoList: [{ skuId: v.id, num: 1, spu: d.spu, productType: 0, sku: v.sku }],
});
// → data[]: carrierProductLineInfo.carrierProductNameEn, fastestDuration, slowestDuration (days),
//   feeDetail.actTotalAmount (USD). A fee of null means the line can't ship it.
// For a bundle, pass several variants in skuIdList and variantInfoList with the combined weight.
```

The product page URL is `/find-product/product-detail?id=<id>`. The page states "1-3 days" processing
"for 80% of orders".
