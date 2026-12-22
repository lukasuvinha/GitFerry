# Testes de ponta a ponta com um Obsidian de verdade (fase B, plano 046).
# Só ferramentas de tela virtual e as bibliotecas que o Electron (Obsidian) precisa. Nada de token aqui:
# o GitHub é de mentira, em memória, dentro do próprio Obsidian.
FROM node:24-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      xvfb herbstluftwm x11-xserver-utils procps ca-certificates \
      libgtk-3-0 libnss3 libasound2 libgbm1 libxss1 libxshmfence1 libdrm2 libx11-xcb1 \
      libxkbfile1 libsecret-1-0 libnotify4 libatspi2.0-0 libxtst6 libuuid1 xdg-utils fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

# Usuário comum (uid 1000, o mesmo dono dos arquivos do projeto): o Obsidian não roda como root.
USER node
WORKDIR /work
ENV DISPLAY=:99
