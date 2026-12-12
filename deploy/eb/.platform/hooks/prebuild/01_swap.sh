#!/bin/bash
# 1 GB swapu jako bufor bezpieczeństwa dla MySQL + Node na instancji 2 GB
set -e
if [ ! -f /swapfile ]; then
  dd if=/dev/zero of=/swapfile bs=1M count=1024
  chmod 600 /swapfile
  mkswap /swapfile
fi
swapon --show | grep -q /swapfile || swapon /swapfile
mkdir -p /var/app/varify-mysql
