'use strict';
// The worker only receives pixels and numeric settings, never a file or URL.
importScripts('develop-color.js', 'develop-optics.js');
self.onmessage = ({data:{image, settings}}) => {
  GYColor.apply(image, settings);
  GYOptics.apply(image, settings);
  self.postMessage(image, [image.data.buffer]);
};
