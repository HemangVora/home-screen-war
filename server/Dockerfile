FROM node:22-alpine
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data
WORKDIR /app
COPY server.js page.html prompt.txt og.pn[g] ./
EXPOSE 8080
# The Fly volume at /data belongs to root, and this server holds no secret and runs no other code.
CMD ["node", "server.js"]
