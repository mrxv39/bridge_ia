// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src\types\conversation.ts

export type ConversationBridgeResponse = {
  ok?: boolean;
  reply?: string;
  response?: string;
  text?: string;
  output?: string;
  error?: string;
  elapsedMs?: number;
};

export type ConversationMessage = {
  id: string;
  role: "user" | "bridge";
  text: string;
  createdAt: string;
  elapsedMs?: number;
};
