import { drawSky, type SkyRequest } from './skyDrawing';

self.onmessage = ({ data }: MessageEvent<SkyRequest>) => {
  const layers = drawSky(data, () => new OffscreenCanvas(1, 1));
  const images = layers.map((layer) => layer.transferToImageBitmap());
  self.postMessage(images, { transfer: images });
};
