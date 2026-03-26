// src/hooks/useSocket.ts
import { useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';

export const useSocket = (url: string) => {
  const [socket, setSocket] = useState<Socket | null>(null);

  useEffect(() => {
    console.log("Tentative de connexion socket vers:", url);

    const socketInstance = io(url, {
      reconnectionAttempts: 5,
    });

    socketInstance.on('connect', () => {
      console.log("✅ Connecté au serveur Socket.io avec ID:", socketInstance.id);
      setSocket(socketInstance);
    });

    socketInstance.on('connect_error', (err) => {
      console.error("❌ Erreur de connexion Socket:", err.message);
    });

    return () => {
      console.log("Déconnexion du socket...");
      socketInstance.disconnect();
    };
  }, [url]);

  return socket;
};