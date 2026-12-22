#!/bin/bash
# Based on docker-entrypoint.sh of https://github.com/wiremock/wiremock-docker (Apache License 2.0)

set -e

# Set `java` command if needed
if [ "$1" = "" ] || [ "${1:0:1}" = "-" ]; then
  # JAVA_OPTS and WIREMOCK_OPTIONS are unquoted on purpose: they hold several options
  # --add-exports: the jar manifest has it too, but that only counts with `java -jar`; needed to generate certificates
  # shellcheck disable=SC2086
  set -- java --add-exports=java.base/sun.security.x509=ALL-UNNAMED $JAVA_OPTS -cp "/var/wiremock/lib/*:/var/wiremock/extensions/*" wiremock.Run "$@"
fi

# allow the container to be started with `-e uid=`
if [ "$uid" != "" ]; then
  # Change the ownership of /home/wiremock to $uid
  chown -R "$uid:$uid" /home/wiremock
  # Not --init-groups as in the original: that fails for every uid without an entry in /etc/passwd
  set -- setpriv --reuid="$uid" --regid="$uid" --clear-groups "$@"
fi

# shellcheck disable=SC2086
exec "$@" $WIREMOCK_OPTIONS
