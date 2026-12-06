import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function localMotionPipelinePlugin(): Plugin {
  return {
    name: 'local-motion-pipeline-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/')) {
          next();
          return;
        }
        void import('./pipeline/bridgeServer')
          .then(({ handlePipelineApiRequest }) => handlePipelineApiRequest(req, res))
          .then((handled) => {
            if (!handled) next();
          })
          .catch((err) => {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
          });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localMotionPipelinePlugin()],
  base: './',
});
