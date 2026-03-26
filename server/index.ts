// server/index.ts
import "dotenv/config";
import { createServer } from "http";
import { Server } from "socket.io";
import { registerGameHandlers } from "./socket/gameHandlers"; // Importe tes handlers

const httpServer = createServer();

const io = new Server(httpServer, {
  cors: {
    origin: true, // Autorise toutes les origines pour le debug
    methods: ["GET", "POST"]
  }
});

console.log("beginning");
io.on("connection", (socket) => {
  console.log("Connexion établie:", socket.id);

  // On enregistre les handlers ici
  registerGameHandlers(io, socket);

  socket.on("disconnect", () => {
    console.log("Déconnexion:", socket.id);
  });
});

httpServer.listen(4000, "0.0.0.0", () => {
  console.log("Serveur démarré sur le port 4000 (0.0.0.0)");
});
