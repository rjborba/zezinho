import { Card } from "@/components/ui/card";
import type { Metadata } from "next";
import Image from "next/image";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Acesso" };

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <Card className="w-full max-w-[400px] gap-4 rounded-[26px] border-border p-7 [&>h1]:text-2xl [&>h1]:font-bold">
        <Image src="/zezinho-logo.png" width={96} height={96} alt="" />
        <h1>Acessar o Zezinho</h1>
        <LoginForm />
      </Card>
    </main>
  );
}
