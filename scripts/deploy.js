const hre = require("hardhat");

async function main() {
  console.log("====================================================");
  console.log(" Starting deployment of Crowdfunding System...");
  console.log("====================================================");

  // 1. Деплоим Фабрику (Токен создастся автоматически в конструкторе Фабрики)
  const ConcertFactory = await hre.ethers.getContractFactory("ConcertFactory");
  const factory = await ConcertFactory.deploy();

  // Ждем завершения деплоя
  await factory.waitForDeployment();
  const factoryAddress = await factory.getAddress();

  // 2. Получаем адрес глобального токена из контракта Фабрики
  const tokenAddress = await factory.rewardToken();

  console.log(" Deployment Successful!");
  console.log("----------------------------------------------------");
  console.log(` Factory Contract Address: ${factoryAddress}`);
  console.log(` Global Reward Token (GCP): ${tokenAddress}`);
  console.log("----------------------------------------------------");
  console.log(" Copy these addresses to your app.js and report.");
  console.log("====================================================");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(" Deployment failed:");
    console.error(error);
    process.exit(1);
  });