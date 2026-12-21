FROM wiremock/wiremock:3.13.3-1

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
LABEL org.label-schema.docker.cmd="docker run -it --rm -p 8080:8080 -v $PWD/stubs:/home/wiremock holomekc/wiremock-gui:latest"
LABEL org.label-schema.docker.cmd.debug="docker run -it --rm -p 8080:8080 -v $PWD/stubs:/home/wiremock holomekc/wiremock-gui:latest --verbose"
LABEL org.label-schema.docker.cmd.help="docker run -it --rm -p 8080:8080 -v $PWD/stubs:/home/wiremock holomekc/wiremock-gui:latest --help"

# Update again in case we need to update before wiremock image is updated.
# /usr/bin/pebble comes with the Ubuntu rock base image, is not a deb package (apt cannot update it) and is not used:
# WireMock starts via /docker-entrypoint.sh. Its outdated Go runtime made the nightly image scan rebuild every night.
RUN apt-get update && apt-get upgrade -y && rm -f /usr/bin/pebble

ARG WIREMOCK_VERSION

# we remove the official standalone jar to reduce image size and download our own file
RUN rm /var/wiremock/lib/*.jar && \
    curl -fL "https://github.com/holomekc/wiremock/releases/download/$WIREMOCK_VERSION/wiremock-standalone-$WIREMOCK_VERSION.jar" -o /var/wiremock/lib/wiremock.jar
