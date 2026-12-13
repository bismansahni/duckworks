export default {
  optimizeDeps: {
    include: [
      'lucide',
      'three',
      'three/examples/jsm/geometries/RoundedBoxGeometry.js',
      'three/examples/jsm/utils/BufferGeometryUtils.js',
    ],
  },
  build: {
    chunkSizeWarningLimit: 600,
  },
}
