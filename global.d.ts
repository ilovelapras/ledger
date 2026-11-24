// NativeWind's `className` props come from nativewind-env.d.ts.
declare module '*.css';
// A .wasm import is bundled as a file and gives its URL (metro.config.js assetExts).
declare module '*.wasm' {
  const url: string;
  export default url;
}
