
@echo off
title PSI Server

cd /D "inline-inspection-dashboard"

echo ============================
echo       STARTING PSI SERVER
echo ============================

call npm run psi-server

pause
