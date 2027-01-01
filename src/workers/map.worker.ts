import { listen } from './early.ts';
import '../world/caves.ts';
import { paintAtlas } from '../world/cartography.ts';
listen(async (e: MessageEvent<{ key: string; x: number; z: number; mpp: number; size: number }>) => { const { key, x, z, mpp, size } = e.data, px = paintAtlas(x, z, mpp, size), bitmap = await createImageBitmap(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, size, size)); postMessage({ key, bitmap }, { transfer: [bitmap] }); });
