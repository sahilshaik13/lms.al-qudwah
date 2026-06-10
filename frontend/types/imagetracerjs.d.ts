declare module 'imagetracerjs' {
  interface ImageTracerOptions {
    ltres?: number;
    qtres?: number;
    pathomit?: number;
    colorsampling?: number;
    numberofcolors?: number;
    mincolorratio?: number;
    colorquantcycles?: number;
    scale?: number;
    strokewidth?: number;
    linefilter?: boolean;
    viewbox?: boolean;
    desc?: boolean;
  }

  const ImageTracer: {
    imageToSVG: (
      url: string,
      callback: (svg: string) => void,
      options?: ImageTracerOptions
    ) => void;
  };

  export default ImageTracer;
}
