// Product photos are stored inside the product as data URLs. Lists send a small link per photo instead,
// so a catalogue of a few hundred products is not many megabytes, and each photo is cached by the device.
const DATA_URL = /^data:(image\/(?:png|jpe?g|webp|gif));base64,/;
const LINK = /\/api\/products\/[a-f\d]{24}\/images\/\d+\?v=([\w%.-]+)$/i;

// Changes when the photo changes, so a cached link never shows an old picture.
export const imageVersion = (source) => encodeURIComponent(`${source.length}-${source.slice(-10)}`);

export function linkImage(productId, source, index) {
  return DATA_URL.test(source || '') ? `/api/products/${productId}/images/${index}?v=${imageVersion(source)}` : source;
}

export function withImageLinks(product) {
  if (!product?.images?.length) return product;
  return { ...product, images: product.images.map((source, index) => linkImage(product._id, source, index)) };
}

// An edit sends back the links it was given: put the stored photos in their place.
export function restoreImages(incoming, stored = []) {
  return incoming.map((value) => {
    const match = typeof value === 'string' && value.match(LINK);
    return match ? stored.find((source) => imageVersion(source) === match[1]) : value;
  }).filter(Boolean);
}

export function decodeImage(source) {
  const match = DATA_URL.exec(source || '');
  return match ? { type: match[1], body: Buffer.from(source.slice(match[0].length), 'base64') } : null;
}
