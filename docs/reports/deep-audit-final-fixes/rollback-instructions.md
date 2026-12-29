# Rollback

Restore the prior approved app image and matching asset manifest through the existing EC2 release process. Recreate only the app service with the previous configuration. Keep database and media volumes intact. Recheck /healthz, the homepage, QR access and consent defaults. Locally reverse only reviewed audit hunks. A blanket reset would lose pre-existing edits.
