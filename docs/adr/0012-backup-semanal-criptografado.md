# 0012. Backup semanal criptografado no GitHub Actions

- **Data:** 2026-12-02
- **Status:** aceito
- **PR:** issue #58

## Contexto

O banco de produção fica no Neon, plano grátis ([0003](0003-postgres-neon-e-render.md)).
Ele oferece restauração para qualquer momento das **últimas 6 horas** (com até 1 GB de
histórico) e **1 snapshot manual**, sem backup agendado. Isso cobre um erro percebido na
hora, mas não um problema notado no dia seguinte nem a perda do projeto ou da conta, porque
tudo fica dentro do próprio Neon.

Restrições: custo zero, repositório **público** e dados pessoais (e-mail, nome e treinos),
que a [política de privacidade](../privacidade.md) promete manter com acesso restrito ao time.

Opções consideradas:

- **Só o Neon:** grátis e sem trabalho, mas 6 horas é pouco e não protege contra perder o
  projeto.
- **Artifact do Actions sem criptografia:** simples, mas qualquer pessoa logada no GitHub
  baixa artifacts de repositório público. Descartado.
- **Bucket (S3, R2, Google Drive):** guarda por mais tempo, mas exige criar conta e chave
  de acesso em mais um serviço, e o plano grátis desses serviços pede cartão ou tem regras
  que mudam.
- **Artifact do Actions criptografado:** grátis, sem serviço novo, e o arquivo é ilegível
  sem a senha.

## Decisão

Um workflow agendado faz **`pg_dump` toda semana**, **criptografa com gpg (AES-256, senha
simétrica no secret `BACKUP_PASSPHRASE`) antes de gravar no disco** e guarda o arquivo como
**artifact por 90 dias** (o máximo do GitHub para repositório público).

- Semanal, como pede a issue: o banco é pequeno e muda pouco, e cada execução acorda o
  banco do Neon, que tem cota mensal de computação. Para perdas recentes existe a janela de
  6 horas do Neon.
- Os secrets ficam no environment `backup`, liberado só para a `main`.
- A restauração é um script (`scripts/db/restaurar-backup.sh`) que só aceita banco vazio, e
  o CI faz a ida e volta (backup, restauração e comparação das contagens) em todo PR.
- Roteiro e configuração: [`docs/operacao.md`](../operacao.md).

## Consequências

- Dá para voltar até ~90 dias, com no máximo uma semana de dados perdidos, sem custo e sem
  conta nova.
- **A senha é o ponto fraco:** perdida, os backups não servem para nada; vazada, quem tiver
  um artifact antigo lê os dados. Ela precisa ficar guardada fora do GitHub, com o time.
- Artifacts de repositório público podem ser baixados por qualquer pessoa logada: a
  proteção depende só da criptografia. Por isso o CI confere que o arquivo não tem dados
  legíveis.
- Dados apagados a pedido do usuário continuam nos backups por até 90 dias (está na
  política de privacidade).
- O GitHub desliga workflows agendados depois de 60 dias sem commits no repositório. Se o
  projeto parar, alguém precisa reativar.
- O `pg_dump` usado é o 18, que lê bancos do 9.2 ao 18. Se o Neon passar para uma versão
  mais nova, atualize a versão no workflow, no CI e no `scripts/db/_comum.sh`.
