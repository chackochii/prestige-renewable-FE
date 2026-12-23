// Whether a stored file is a picture a browser can show. HEIC is left out: browsers cannot draw it.

const IMAGE_NAME = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;

/** file: { mime | type, filename | name } */
export const isImageFile = (file) => /^image\/(?!heic|heif)/i.test(file?.mime || file?.type || "") || IMAGE_NAME.test(file?.filename || file?.name || "");

/** An iPhone HEIC/HEIF photo: stored fine, but most browsers cannot draw it, so it is offered as a link instead. */
export const isHeicFile = (file) => /^image\/(heic|heif)$/i.test(file?.mime || file?.type || "") || /\.(heic|heif)$/i.test(file?.filename || file?.name || "");
