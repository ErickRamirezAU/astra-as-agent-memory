"use client";

import { useEffect, useState } from "react";

import { AppHeader, UserSelect, useCurrentUser } from "@/components/app-header";
import { ChatInterface } from "@/components/chat-interface";
import { api } from "@/lib/api";

export default function ChatPage() {
  const [user, setUser] = useCurrentUser();
  const [users, setUsers] = useState<string[]>([]);

  useEffect(() => {
    api.users().then((list) => setUsers(list.map((u) => u.user_id))).catch(() => {});
  }, []);

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader title="Agent memory demo" link={{ href: "/admin", label: "Memory console →" }}>
        <UserSelect user={user} onChange={setUser} users={users} />
      </AppHeader>
      <ChatInterface key={user} user={user} />
    </div>
  );
}
