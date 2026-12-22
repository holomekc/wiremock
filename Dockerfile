# Based on https://github.com/wiremock/wiremock-docker (Apache License 2.0)
FROM eclipse-temurin:25-jre

# Update again in case we need to update before the temurin image is updated.
# curl: for the build and the health check, wget: was part of the image before
RUN apt-get update && \
    apt-get upgrade -y && \
    apt-get install -y --no-install-recommends curl wget && \
    rm -rf /var/lib/apt/lists/*

# /usr/bin/pebble comes with the Ubuntu base image but is no deb package, so apt does not update it.
# Replace it with the current release; bump version and checksums when the image scan reports pebble.
ARG PEBBLE_VERSION=v1.33.5
RUN set -eux; \
    arch="$(dpkg --print-architecture)"; \
    case "$arch" in \
      amd64) asset=amd64; sha=8cfb6d9cb44f63f30af5bbe662e0d5362f1c7911085e2e351c868fac11ca96f3 ;; \
      arm64) asset=arm64; sha=2154f42de8dc8932ec483f53d9cdfb1365dff94d0be0447b419e6a275cb7a5b6 ;; \
      *) echo "no pebble release for $arch" >&2; exit 1 ;; \
    esac; \
    curl -fsSL -o /tmp/pebble.tar.gz "https://github.com/canonical/pebble/releases/download/${PEBBLE_VERSION}/pebble_${PEBBLE_VERSION}_linux_${asset}.tar.gz"; \
    echo "$sha  /tmp/pebble.tar.gz" | sha256sum -c -; \
    tar -xzf /tmp/pebble.tar.gz --no-same-owner -C /usr/bin pebble; \
    rm /tmp/pebble.tar.gz

ARG WIREMOCK_VERSION
ENV WIREMOCK_VERSION=$WIREMOCK_VERSION

WORKDIR /home/wiremock

RUN mkdir -p /home/wiremock/mappings /home/wiremock/__files /var/wiremock/lib /var/wiremock/extensions && \
    curl -fL "https://github.com/holomekc/wiremock/releases/download/$WIREMOCK_VERSION/wiremock-standalone-$WIREMOCK_VERSION.jar" -o /var/wiremock/lib/wiremock.jar

COPY --chmod=755 docker-entrypoint.sh /

EXPOSE 8080 8443

HEALTHCHECK --start-period=5s --start-interval=100ms CMD curl -f http://localhost:8080/__admin/health || exit 1

ENTRYPOINT ["/docker-entrypoint.sh"]

# Last, because the build date changes daily
ARG BUILD_DATE

LABEL maintainer="Christopher Holomek <holomekc.github@gmail.com>"
LABEL org.label-schema.name="wiremock-gui"
LABEL org.label-schema.build-date=${BUILD_DATE}
LABEL org.label-schema.version=${WIREMOCK_VERSION:-1.0}
LABEL org.label-schema.description="Extends WireMock with a graphical user interface"
LABEL org.label-schema.url="https://github.com/holomekc/wiremock"
LABEL org.label-schema.vcs-url="https://github.com/holomekc/wiremock"
# LABEL org.label-schema.vcs-ref=${GIT_SHA:0:7}
LABEL org.label-schema.vendor="Christopher Holomek"
LABEL org.label-schema.schema-version="1.0"
LABEL org.label-schema.docker.cmd="docker run -it --rm -p 8080:8080 -v \$PWD/stubs:/home/wiremock holomekc/wiremock-gui:latest"
LABEL org.label-schema.docker.cmd.debug="docker run -it --rm -p 8080:8080 -v \$PWD/stubs:/home/wiremock holomekc/wiremock-gui:latest --verbose"
LABEL org.label-schema.docker.cmd.help="docker run -it --rm -p 8080:8080 -v \$PWD/stubs:/home/wiremock holomekc/wiremock-gui:latest --help"
