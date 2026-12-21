# Local photo inference

The browser worker loads the following Apache 2.0 components on demand. See LICENSE.

- Google LiteRT.js [@litertjs/core 2.6.0](https://www.npmjs.com/package/@litertjs/core/v/2.6.0) browser entry and compatibility WASM runtime. The entry imports the adjacent utils.js in place of the bare npm specifier.
- [@litertjs/wasm-utils 2.6.0](https://www.npmjs.com/package/@litertjs/wasm-utils/v/2.6.0) browser entry renamed utils.js.
- MediaPipe [selfie segmentation float16 v1](https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite) as selfie.tflite and [BlazeFace short range float16 v1](https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite) as face.tflite.

Model preprocessing and decoding follow the MediaPipe [segmentation](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/modules/selfie_segmentation/selfie_segmentation_cpu.pbtxt), [face detection](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/modules/face_detection/face_detection.pbtxt) and [short range](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/modules/face_detection/face_detection_short_range.pbtxt) graphs. The worker uses the highest scoring box in each overlapping group.
