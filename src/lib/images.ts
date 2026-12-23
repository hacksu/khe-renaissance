export const publishedImage = (url: string) =>
    /\.svg(?:[?#]|$)/i.test(url) ? `/api/svg?url=${encodeURIComponent(url)}` : url;
