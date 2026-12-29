'use strict';
// The worker only receives pixels and numeric settings, never a file or URL.
importScripts('develop-color.js', 'develop-optics.js', 'develop-creative.js');
const creative = GYCreative.create();
self.onmessage = async ({data:{image, settings}}) => {
  try {
    GYColor.apply(image, settings);
    await creative.apply(image, settings);
    GYOptics.apply(image, settings);
    self.postMessage(image, [image.data.buffer]);
  } catch (error) {
    self.postMessage({error:error.message || '照片处理失败，请重新选择效果'});
  }
};
