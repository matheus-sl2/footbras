# Deploy 24/7 Gratuito na Oracle Cloud (Always Free)

A **Oracle Cloud Always Free** oferece servidor Linux gratuito para sempre com **10 TB de banda/mês** (2.000× mais que o Render), **sem hibernar nunca** e suporte completo a **WebSocket + HTTPS**.

---

## Passo 1 — Criar a conta e a VM (Instância) gratuita
1. Acesse [https://www.oracle.com/br/cloud/free/](https://www.oracle.com/br/cloud/free/) e crie sua conta gratuita *(escolha a região **Brazil East (São Paulo)** ou **Vinhedo** para ping baixíssimo!)*.
2. No painel da Oracle Cloud, vá em **Computação → Instâncias → Criar instância**:
   - **Nome:** `footbras`
   - **Imagem:** `Canonical Ubuntu 24.04` (ou `22.04`)
   - **Forma (Shape):** clique em *Alterar forma* → selecione **Ampere (`VM.Standard.A1.Flex`)** com **1 ou 2 OCPUs e 6 GB de RAM** *(100% Always Free!)* — ou, se São Paulo estiver sem capacidade ARM no momento, escolha **AMD (`VM.Standard.E2.1.Micro`)** *(também 100% Always Free e suficiente para o Footbras!)*.
   - **Chaves SSH:** clique em **Salvar chave privada** (`.key`) no seu PC.
3. Clique em **Criar** e anote o **Endereço IP público** da instância (ex: `129.148.xx.xx`).

---

## Passo 2 — Liberar portas 80 e 443 no painel da Oracle
1. Na página da instância criada, clique na **Sub-rede (Subnet)** → clique na **Lista de Segurança Padrão (Default Security List)**.
2. Clique em **Adicionar Regras de Entrada (Add Ingress Rules)** e adicione **2 regras**:
   - **CIDR de Origem:** `0.0.0.0/0` | **Protocolo:** `TCP` | **Porta de Destino:** `80`
   - **CIDR de Origem:** `0.0.0.0/0` | **Protocolo:** `TCP` | **Porta de Destino:** `443`

---

## Passo 3 — Instalar o Footbras em 1 comando
Conecte na VM pelo PowerShell do seu Windows:
```powershell
ssh -i caminho\para\sua-chave.key ubuntu@SEU_IP_PUBLICO
```

Dentro da VM Ubuntu, rode **este único comando**:
```bash
curl -fsSL https://raw.githubusercontent.com/matheus-sl2/footbras/main/deploy/oracle-cloud/setup-oracle-vm.sh | sudo bash
```

*(Opcional — se quiser já conectar seu banco **Neon Postgres** para continuar os saves antigos do Render, rode passando a `DATABASE_URL`:)*
```bash
curl -fsSL https://raw.githubusercontent.com/matheus-sl2/footbras/main/deploy/oracle-cloud/setup-oracle-vm.sh | sudo DATABASE_URL="SUA_URL_DO_NEON" bash
```

---

## Pronto!
O script instala automaticamente:
- **Node.js 24 LTS**
- **Build completo** do Footbras (`/opt/footbras`)
- **Serviço `systemd` (`footbras.service`)** rodando 24/7 com reinício automático
- **Caddy com HTTPS automático gratuito** em `https://footbras.SEU-IP.sslip.io` *(WebSocket `wss://` funcionando sem precisar comprar domínio!)*

### Como atualizar o jogo na VM no futuro
Sempre que fizermos novidades e subirmos no GitHub, basta conectar via SSH e rodar:
```bash
sudo bash /opt/footbras/deploy/oracle-cloud/update-footbras.sh
```
