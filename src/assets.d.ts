/// <reference types="vite/client" />

declare module "*.bin?inline" {
  const dataUrl: string;
  export default dataUrl;
}

declare module "*.onnx?inline" {
  const dataUrl: string;
  export default dataUrl;
}

declare module "*.onnx?url" {
  const url: string;
  export default url;
}
