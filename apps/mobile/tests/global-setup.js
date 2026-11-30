// Roda uma vez antes de todos os testes ("globalSetup" no package.json).
// Fuso fixo: datas formatadas dão o mesmo resultado em qualquer máquina e no CI.
// (Feito aqui, e não no script "test", para funcionar também no Windows.)
module.exports = () => {
  process.env.TZ = "America/Sao_Paulo";
};
