// --- CONFIGURATION ---
const FACTORY_ADDRESS = "0xEBfE2eA4a2a0cd9FC8aF4EAbBb957C2731bd4fb2"; 
const REWARD_TOKEN_ADDRESS = "0xD62688Bea5Bb69b3E6f3a5507B1530aC5d0D7489"; 

const FACTORY_ABI = [
    "function createConcert(string _name, uint256 _goal, uint256 _minutes) public",
    "function getDeployedConcerts() public view returns (address[])"
];
const CONCERT_ABI = [
    "function concertName() view returns (string)",
    "function totalRaised() view returns (uint256)",
    "function goal() view returns (uint256)",
    "function getTimeLeft() view returns (uint256)",
    "function buyTicket() payable",
    "function claimRefund() public",
    "function withdraw() public",
    "function deleteConcert() public",
    "function isDeleted() view returns (bool)",
    "function organizer() view returns (address)",
    "function getUserTickets(address) view returns (uint256[])",
    "function tokenURI(uint256) view returns (string)",
    "function transferFrom(address, address, uint256) public"
];
const TOKEN_ABI = ["function balanceOf(address) view returns (uint256)"];

let provider, signer, userAddress;
let pendingDeleteAddr = null;

// --- INITIALIZATION ---
async function init() {
    if (typeof window.ethereum !== 'undefined') {
        provider = new ethers.providers.Web3Provider(window.ethereum);
        
        document.getElementById('connectButton').onclick = connectWallet;
        document.getElementById('createButton').onclick = createConcert;

        if (localStorage.getItem('isWalletConnected') === 'true') {
            const accounts = await provider.listAccounts();
            if (accounts.length > 0) await connectWallet();
        }

        await loadConcerts();
        setInterval(async () => {
            await loadConcerts();
            if (userAddress) await updateBalances();
        }, 15000);

        window.ethereum.on('accountsChanged', (accs) => {
            if (accs.length === 0) localStorage.removeItem('isWalletConnected');
            window.location.reload();
        });
    }
}

// --- WALLET & BALANCES ---
async function connectWallet() {
    try {
        const accounts = await provider.send("eth_requestAccounts", []);
        signer = provider.getSigner();
        userAddress = accounts[0];
        localStorage.setItem('isWalletConnected', 'true');
        
        document.getElementById('walletAddress').innerText = `${userAddress.slice(0, 6)}...${userAddress.slice(-4)}`;
        document.getElementById('connectButton').style.display = "none";
        
        showToast("Connected to Sepolia", "success");
        await updateBalances();
        await loadUserData();
    } catch (e) { showToast("Connection failed", "error"); }
}

async function updateBalances() {
    if (!userAddress) return;
    try {
        const ethBal = await provider.getBalance(userAddress);
        document.getElementById('userEthDisplay').innerText = `${parseFloat(ethers.utils.formatEther(ethBal)).toFixed(4)} ETH`;

        const token = new ethers.Contract(REWARD_TOKEN_ADDRESS, TOKEN_ABI, provider);
        const gcpBal = await token.balanceOf(userAddress);
        document.getElementById('userTokenDisplay').innerText = `${parseFloat(ethers.utils.formatEther(gcpBal)).toFixed(2)} RT`;
    } catch (e) { console.error("Balance update failed", e); }
}

// --- CONCERTS LOGIC ---
async function loadConcerts() {
    const factory = new ethers.Contract(FACTORY_ADDRESS, FACTORY_ABI, provider);
    const addresses = await factory.getDeployedConcerts();
    const list = document.getElementById('concertsList');
    let html = "";

    for (let addr of addresses) {
        try {
            const c = new ethers.Contract(addr, CONCERT_ABI, provider);
            if (await c.isDeleted()) continue;
            
            const name = await c.concertName();
            const raised = await c.totalRaised();
            const goal = await c.goal();
            const timeLeft = await c.getTimeLeft();
            const organizer = await c.organizer();
            
            const isExpired = timeLeft.toNumber() === 0;
            const isGoalReached = raised.gte(goal);
            const isOwner = userAddress && organizer.toLowerCase() === userAddress.toLowerCase();
            const progress = goal.gt(0) ? (raised.mul(100).div(goal)).toNumber() : 0;

            const contractBalance = await provider.getBalance(addr); // Получаем текущий баланс контракта
            const isWithdrawn = isGoalReached && isExpired && contractBalance.eq(0);

            let actions = "";
            if (!isExpired) {
                actions = `<input type="number" id="amt-${addr}" placeholder="ETH" step="0.01" class="mini-input">
                           <button onclick="buyTicket('${addr}')" class="btn-accent mini-btn">Buy</button>`;
            } else {
                if (!isGoalReached) {
                    actions = `<button onclick="claimRefund('${addr}')" class="btn-error mini-btn">Refund</button>`;
                } else if (isOwner) {
                    if (isWithdrawn) {
                        // Если цель достигнута, время вышло и денег на контракте нет — значит вывели
                        actions = `<span class="status-label success">Withdrawn</span>`;
                    } else {
                        actions = `<button onclick="withdrawFunds('${addr}')" class="btn-success mini-btn">Withdraw Funds</button>`;
                    }
                } else {
                    actions = `<span class="status-label">Campaign Ended</span>`;
                }
            }

            const delBtn = isOwner ? `<button onclick="deleteConcert('${addr}')" class="card-delete-btn">✕</button>` : "";

            html += `
                <div class="concert-card">
                    <div class="concert-img" style="background:linear-gradient(45deg, #1e293b, #6366f1)">
                        ${name.charAt(0)}${delBtn}
                    </div>
                    <div class="card-content">
                        <div class="card-header">
                            <h3>${name}</h3>
                            <span class="time-badge ${isExpired ? 'expired' : ''}">${isExpired ? 'Ended' : Math.floor(timeLeft/60)+'m left'}</span>
                        </div>
                        <div class="progress-container"><div class="progress-fill" style="width:${progress}%"></div></div>
                        <div class="card-stats">
                            <span>${ethers.utils.formatEther(raised)} ETH</span>
                            <span>Goal: ${ethers.utils.formatEther(goal)}</span>
                        </div>
                        <div class="card-actions">${actions}</div>
                    </div>
                </div>`;
        } catch (e) {}
    }
    list.innerHTML = html || "<p class='empty-msg'>No active campaigns</p>";
}

// --- ORGANIZER ACTIONS ---
async function withdrawFunds(addr) {
    if(!signer) return;
    try {
        const c = new ethers.Contract(addr, CONCERT_ABI, signer);
        showToast("Processing withdrawal...", "info");
        const tx = await c.withdraw();
        await tx.wait();
        
        showToast("Funds successfully withdrawn!", "success");
        addHistory(`Withdrew funds from ${addr.slice(0,6)}...`);
        await updateBalances();
        await loadConcerts();
    } catch (e) {
        showToast("Withdrawal failed. Check conditions.", "error");
    }
}

// --- NFT COLLECTION ---
async function loadUserData() {
    if (!userAddress) return;
    await updateBalances();
    const factory = new ethers.Contract(FACTORY_ADDRESS, FACTORY_ABI, provider);
    const addresses = await factory.getDeployedConcerts();
    const grid = document.getElementById('myTicketsGrid');
    let html = "";
    let tiers = { VIP: 0, Gold: 0, Silver: 0, Bronze: 0 };

    for (let addr of addresses) {
        const c = new ethers.Contract(addr, CONCERT_ABI, provider);
        const ids = await c.getUserTickets(userAddress);
        const name = await c.concertName();

        for (let id of ids) {
            const uri = await c.tokenURI(id);
            let rarity = "bronze";
            if (uri.includes("lvyn")) { rarity = "vip"; tiers.VIP++; }
            else if (uri.includes("digj")) { rarity = "gold"; tiers.Gold++; }
            else if (uri.includes("atcc")) { rarity = "silver"; tiers.Silver++; }
            else { tiers.Bronze++; }
            const httpUri = uri.replace("ipfs://", "https://ipfs.io/ipfs/");
            const response = await fetch(httpUri);
            const metadata = await response.json();
            const img = metadata.image.replace("ipfs://", "https://ipfs.io/ipfs/");
            html += `
                <div class="nft-card rarity-${rarity}">
                    <img src="${img}">
                    <div class="nft-badge">${rarity.toUpperCase()}</div>
                    <h4>${name} #${id}</h4>
                    <input type="text" id="to-${addr}-${id}" placeholder="Recipient Address">
                    <button onclick="transferNFT('${addr}', ${id})" class="btn-accent mini-btn" style="width:100%">Transfer</button>
                </div>`;
        }
    }
    grid.innerHTML = html || "<p>You don't have any tickets yet.</p>";
    document.getElementById('tierStats').innerHTML = `
        <div class="stat-row"><span>🥇 VIP Passes</span><span class="stat-value">${tiers.VIP}</span></div>
        <div class="stat-row"><span>🥈 Gold Passes</span><span class="stat-value">${tiers.Gold}</span></div>
        <div class="stat-row"><span>🥉 Silver Passes</span><span class="stat-value">${tiers.Silver}</span></div>`;
}

// --- OTHER ACTIONS ---
async function buyTicket(addr) {
    const val = document.getElementById(`amt-${addr}`).value;
    if (!val || !signer) return showToast("Check amount", "error");
    try {
        const c = new ethers.Contract(addr, CONCERT_ABI, signer);
        const tx = await c.buyTicket({ value: ethers.utils.parseEther(val) });
        showToast("Processing buy...", "info");
        await tx.wait();
        showToast("Success! NFT Minted", "success");
        addHistory(`Bought ticket for ${val} ETH`);
        await updateBalances();
        await loadConcerts();
    } catch (e) { showToast("Purchase failed", "error"); }
}

async function claimRefund(addr) {
    if(!signer) return;
    try {
        const c = new ethers.Contract(addr, CONCERT_ABI, signer);
        const tx = await c.claimRefund();
        showToast("Requesting refund...", "info");
        await tx.wait();
        showToast("Refund successful!", "success");
        addHistory(`Refunded from ${addr.slice(0,6)}`);
        await updateBalances();
        await loadConcerts();
    } catch (e) { showToast("Nothing to refund", "error"); }
}

async function transferNFT(addr, id) {
    const to = document.getElementById(`to-${addr}-${id}`).value;
    if (!ethers.utils.isAddress(to)) return showToast("Invalid address", "error");
    try {
        const c = new ethers.Contract(addr, CONCERT_ABI, signer);
        const tx = await c.transferFrom(userAddress, to, id);
        showToast("Transferring...", "info");
        await tx.wait();
        showToast("NFT Sent!", "success");
        addHistory(`Sent NFT #${id} to ${to.slice(0,6)}...`);
        await loadUserData();
    } catch (e) { showToast("Transfer failed", "error"); }
}

function deleteConcert(addr) {
    pendingDeleteAddr = addr;
    const modal = document.getElementById('confirm-modal');
    modal.classList.add('active');
    document.getElementById('modal-cancel').onclick = () => modal.classList.remove('active');
    document.getElementById('modal-confirm').onclick = async () => {
        modal.classList.remove('active');
        try {
            const c = new ethers.Contract(pendingDeleteAddr, CONCERT_ABI, signer);
            const tx = await c.deleteConcert();
            showToast("Deleting...", "info");
            await tx.wait();
            showToast("Concert deleted", "success");
            addHistory(`Deleted concert at ${pendingDeleteAddr.slice(0,6)}`);
            await loadConcerts();
        } catch (e) { showToast("Delete failed", "error"); }
    };
}

// --- UI UTILS ---
function addHistory(msg) {
    const hist = document.getElementById('txHistory');
    if (hist.querySelector('.empty-msg')) hist.innerHTML = '';
    const now = new Date();
    const time = now.getHours().toString().padStart(2, '0') + ":" + now.getMinutes().toString().padStart(2, '0');
    const item = document.createElement('div');
    item.className = 'history-item';
    item.innerHTML = `<span class="hist-time">[${time}]</span> ${msg}`;
    hist.prepend(item);
}

function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => toast.classList.add('show'), 10);
    setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 400); }, 4000);
}

function showTab(tabId) {
    document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(a => a.classList.remove('active'));
    document.getElementById(tabId).classList.add('active');
    const items = document.querySelectorAll('.nav-item');
    if(tabId === 'main-tab') items[0].classList.add('active');
    else { items[1].classList.add('active'); loadUserData(); }
}

async function createConcert() {
    const name = document.getElementById('cName').value;
    const goal = document.getElementById('cGoal').value;
    const mins = document.getElementById('cMinutes').value;
    if(!signer || !name || !goal || !mins) return showToast("Fill all fields", "info");
    try {
        const factory = new ethers.Contract(FACTORY_ADDRESS, FACTORY_ABI, signer);
        const tx = await factory.createConcert(name, ethers.utils.parseEther(goal), mins);
        showToast("Deploying concert...", "info");
        await tx.wait();
        showToast("Created!", "success");
        addHistory(`Launched "${name}"`);
        await loadConcerts();
    } catch (e) { showToast("Creation failed", "error"); }
}

init();