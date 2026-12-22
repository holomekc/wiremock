# Based on https://github.com/wiremock/wiremock-docker (Apache License 2.0)
FROM eclipse-temurin:25-jre-alpine

# Update again in case we need to update before the temurin image is updated.
# setpriv: the one of busybox cannot change the user, which docker-entrypoint.sh needs for `uid`
RUN apk upgrade --no-cache && \
    apk add --no-cache bash curl openssl setpriv

ARG WIREMOCK_VERSION
ENV WIREMOCK_VERSION=$WIREMOCK_VERSION

WORKDIR /home/wiremock

RUN mkdir -p /home/wiremock/mappings /home/wiremock/__files /var/wiremock/lib /var/wiremock/extensions && \
    curl -fL "https://github.com/holomekc/wiremock/releases/download/$WIREMOCK_VERSION/wiremock-standalone-$WIREMOCK_VERSION.jar" -o /var/wiremock/lib/wiremock.jar

COPY --chmod=755 docker-entrypoint.sh /

EXPOSE 8080 8443

HEALTHCHECK --start-period=5s --start-interval=100ms CMD wget --no-verbose --tries=1 --spider http://localhost:8080/__admin/health || exit 1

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
