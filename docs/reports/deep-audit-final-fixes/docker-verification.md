# Isolated container verification

**PARTIALLY VERIFIED**. Compose started and PostgreSQL TLS, /healthz, public pages, static assets, privacy disclosures and disabled serving passed. The first running probe failed with HTTP 404. Using the publisher record already present in ads.txt and logging the checked paths resolved the verification mismatch. No startup exception markers were detected. The disposable project was removed. The build predates the final Favorites label change.

The Windows host had Docker Engine 29.9.3 and Compose v5.7.1. A no-cache build from Dockerfile.ec2 finished with a unique local image tag. The first isolated Compose invocation exited 125 with “unknown shorthand flag: 'p' in -p”. The retry includes Windows program directory environment variables needed to locate the CLI plugin. The fixture uses a random project, temporary TLS, internal networking and no published ports. The image was built during the audit. Rebuild the final release candidate before deploying.
