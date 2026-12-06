# /reference

Déposez ici vos vidéos de référence (`.mp4`, `.mov`, `.webm`) pour comparer automatiquement :
1. **Les images clés visuelles** (extraction FFmpeg aux timestamps clés)
2. **La cadence des événements** (détection de changements de scène / rythme de montage via `ffprobe` / `ffmpeg` scene-score)

Le script `npm run benchmark` détecte automatiquement tout fichier vidéo dans ce dossier et l'intègre à la comparaison.
