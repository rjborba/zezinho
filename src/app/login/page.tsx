import type { Metadata } from "next";
import Image from "next/image";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Acesso" };

export default function LoginPage() {
  return (
    <main className="access-page">
      <section className="access-card">
        <Image src="/zezinho-logo.png" width={96} height={96} alt="" />
        <h1>Acessar o Zezinho</h1>
        <LoginForm />
      </section>
    </main>
  );
}
