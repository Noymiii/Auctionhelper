// Add a global error listener for easier debugging
window.addEventListener('error', function(event) {
    console.error('Global Error caught:', event.message || event);
    alert('App Error: ' + (event.message || event) + '\nPlease check console.');
});

// ── Constants ────────────────────────────────────────────────
const STATUSES = ['pending', 'invoiced', 'paid', 'shipped'];
const STATUS_LABELS = { pending: 'Pending', invoiced: 'Invoiced', paid: 'Paid', shipped: 'Shipped' };
const STATUS_ICONS = { pending: '⏳', invoiced: '📩', paid: '✅', shipped: '📦' };

// ── State Management ─────────────────────────────────────────
let appData = {
    activeBatchId: null,
    batches: {},
    knownBuyers: []
};

// ── DOM Elements ─────────────────────────────────────────────
const form = document.getElementById('add-item-form');
const quickPasteInput = document.getElementById('quick-paste');
const buyerNameInput = document.getElementById('buyer-name');
const cardDetailsInput = document.getElementById('card-details');
const bidAmountInput = document.getElementById('bid-amount');
const buyersContainer = document.getElementById('buyers-container');
const clearBatchBtn = document.getElementById('clear-batch-btn');
const deleteBatchBtn = document.getElementById('delete-batch-btn');
const newBatchBtn = document.getElementById('new-batch-btn');
const batchSelect = document.getElementById('batch-select');
const currentBatchNameLabel = document.getElementById('current-batch-name');
const toast = document.getElementById('toast');
const buyerNamesList = document.getElementById('buyer-names-list');
const exportCsvBtn = document.getElementById('export-csv-btn');
const searchInput = document.getElementById('search-buyers');

// Stats elements
const statsPending = document.getElementById('stats-pending');
const statsInvoiced = document.getElementById('stats-invoiced');
const statsPaid = document.getElementById('stats-paid');
const statsShipped = document.getElementById('stats-shipped');
const statsRevenue = document.getElementById('stats-revenue');
const statsCollected = document.getElementById('stats-collected');

// ── Load / Save ──────────────────────────────────────────────
function loadData() {
    try {
        const saved = localStorage.getItem('optcg_auction_app_data');
        if (saved) {
            appData = JSON.parse(saved);

            if (!appData || typeof appData !== 'object' || Array.isArray(appData)) {
                initDefaultBatch();
            } else {
                if (!appData.batches || Object.keys(appData.batches).length === 0) {
                    initDefaultBatch();
                }
                if (!appData.activeBatchId || !appData.batches[appData.activeBatchId]) {
                    appData.activeBatchId = Object.keys(appData.batches)[0];
                }
                if (!appData.knownBuyers) {
                    appData.knownBuyers = [];
                    if (appData.batches) {
                        Object.values(appData.batches).forEach(batch => {
                            if (batch.buyers) {
                                Object.keys(batch.buyers).forEach(buyer => {
                                    if (!appData.knownBuyers.includes(buyer)) {
                                        appData.knownBuyers.push(buyer);
                                    }
                                });
                            }
                        });
                    }
                }
                // ── Migrate isPaid → status ──
                migrateStatuses();
            }
        } else {
            const oldData = localStorage.getItem('optcg_auction_data');
            initDefaultBatch();
            if (oldData) {
                const parsedOld = JSON.parse(oldData);
                const batchId = appData.activeBatchId;
                if (parsedOld && typeof parsedOld === 'object') {
                    Object.keys(parsedOld).forEach(buyer => {
                        appData.batches[batchId].buyers[buyer] = {
                            status: 'pending',
                            items: Array.isArray(parsedOld[buyer]) ? parsedOld[buyer] : []
                        };
                    });
                }
                localStorage.removeItem('optcg_auction_data');
            }
        }
    } catch (e) {
        console.error('Error in loadData', e);
        initDefaultBatch();
    }

    renderBatchSelect();
    renderDashboard();
    renderBuyerNamesList();
}

function migrateStatuses() {
    if (!appData.batches) return;
    Object.values(appData.batches).forEach(batch => {
        if (!batch.buyers) return;
        Object.values(batch.buyers).forEach(buyerInfo => {
            if (buyerInfo.status === undefined) {
                // Convert old isPaid boolean to new status
                buyerInfo.status = buyerInfo.isPaid ? 'paid' : 'pending';
                delete buyerInfo.isPaid;
            }
        });
    });
    saveData();
}

function initDefaultBatch() {
    const defaultId = 'batch_' + Date.now();
    appData = {
        activeBatchId: defaultId,
        batches: {},
        knownBuyers: []
    };
    appData.batches[defaultId] = {
        id: defaultId,
        name: 'Batch ' + new Date().toLocaleDateString(),
        createdAt: Date.now(),
        buyers: {}
    };
}

function saveData() {
    try {
        localStorage.setItem('optcg_auction_app_data', JSON.stringify(appData));
    } catch (e) {
        console.error('Error saving data:', e);
    }
}

function getActiveBatch() {
    if (!appData || !appData.batches || !appData.activeBatchId) return null;
    return appData.batches[appData.activeBatchId];
}

// ── Batch controls ───────────────────────────────────────────
if (newBatchBtn) {
    newBatchBtn.addEventListener('click', () => {
        const batchName = prompt("Enter a name for the new batch (e.g., 'March 15 Auction'):");
        if (!batchName || !batchName.trim()) return;

        const id = 'batch_' + Date.now();
        appData.batches[id] = {
            id: id,
            name: batchName.trim(),
            createdAt: Date.now(),
            buyers: {}
        };
        appData.activeBatchId = id;

        saveData();
        renderBatchSelect();
        renderDashboard();
    });
}

if (batchSelect) {
    batchSelect.addEventListener('change', (e) => {
        appData.activeBatchId = e.target.value;
        saveData();
        renderDashboard();
    });
}

// ── Add Item ─────────────────────────────────────────────────
if (form) {
    form.addEventListener('submit', (e) => {
        e.preventDefault();

        const buyerName = buyerNameInput.value.trim();
        const cardDetails = cardDetailsInput.value.trim();
        const bidAmount = parseInt(bidAmountInput.value.trim(), 10);

        if (!buyerName || !cardDetails || isNaN(bidAmount)) return;

        const batch = getActiveBatch();
        if (!batch) return;

        if (!batch.buyers[buyerName]) {
            batch.buyers[buyerName] = {
                status: 'pending',
                items: []
            };
        }

        batch.buyers[buyerName].items.push({
            card: cardDetails,
            price: bidAmount
        });

        if (!appData.knownBuyers) appData.knownBuyers = [];
        if (!appData.knownBuyers.includes(buyerName)) {
            appData.knownBuyers.push(buyerName);
        }

        saveData();
        renderDashboard();
        renderBuyerNamesList();

        cardDetailsInput.value = '';
        bidAmountInput.value = '';
        cardDetailsInput.focus();
    });
}

// ── Clear / Delete Batch ─────────────────────────────────────
if (clearBatchBtn) {
    clearBatchBtn.addEventListener('click', () => {
        const batch = getActiveBatch();
        if (!batch || Object.keys(batch.buyers).length === 0) return;

        if (confirm(`Are you sure you want to clear ALL buyers from '${batch.name}'?`)) {
            batch.buyers = {};
            saveData();
            renderDashboard();
        }
    });
}

if (deleteBatchBtn) {
    deleteBatchBtn.addEventListener('click', () => {
        const batchKeys = Object.keys(appData.batches);
        if (batchKeys.length <= 1) {
            alert("You cannot delete the only existing batch. Try 'Clear Buyers' instead, or create a new batch first.");
            return;
        }

        const batch = getActiveBatch();
        if (!batch) return;

        if (confirm(`Are you sure you want to completely DELETE '${batch.name}'?`)) {
            delete appData.batches[appData.activeBatchId];
            appData.activeBatchId = Object.keys(appData.batches)[0];
            saveData();
            renderBatchSelect();
            renderDashboard();
        }
    });
}

// ── Search / Filter ──────────────────────────────────────────
if (searchInput) {
    searchInput.addEventListener('input', () => {
        renderDashboard();
    });
}

// ── EVENT DELEGATION ─────────────────────────────────────────
if (buyersContainer) {
    buyersContainer.addEventListener('click', (e) => {
        const target = e.target;
        const button = target.closest('button');

        if (button) {
            const buyerName = button.getAttribute('data-buyer');
            if (!buyerName) return;

            if (button.classList.contains('copy-invoice-btn')) {
                copyInvoice(buyerName);
            } else if (button.classList.contains('copy-reminder-btn')) {
                copyReminder(buyerName);
            } else if (button.classList.contains('copy-tracking-btn')) {
                copyTracking(buyerName);
            } else if (button.classList.contains('clear-buyer-btn')) {
                clearBuyer(buyerName);
            } else if (button.classList.contains('edit-item-btn')) {
                const index = parseInt(button.getAttribute('data-index'), 10);
                editItem(buyerName, index);
            } else if (button.classList.contains('delete-item-btn')) {
                const index = parseInt(button.getAttribute('data-index'), 10);
                deleteItem(buyerName, index);
            }
        }
    });

    // Handle status dropdown changes
    buyersContainer.addEventListener('change', (e) => {
        const target = e.target;
        if (target.classList.contains('status-select')) {
            const buyerName = target.getAttribute('data-buyer');
            const newStatus = target.value;
            setStatus(buyerName, newStatus);
        }
    });
}

// ── Buyer Actions ────────────────────────────────────────────
function editItem(buyerName, index) {
    const batch = getActiveBatch();
    if (!batch || !batch.buyers[buyerName]) return;

    const item = batch.buyers[buyerName].items[index];
    if (!item) return;

    const newCard = prompt("Edit Card Name/Code:", item.card);
    if (newCard === null) return;

    const newPriceStr = prompt("Edit Winning Bid Amount (₱):", item.price);
    if (newPriceStr === null) return;

    const newPrice = parseInt(newPriceStr.trim(), 10);

    if (!newCard.trim() || isNaN(newPrice)) {
        alert("Invalid input. Edit cancelled.");
        return;
    }

    batch.buyers[buyerName].items[index] = {
        card: newCard.trim(),
        price: newPrice
    };

    saveData();
    renderDashboard();
}

function deleteItem(buyerName, index) {
    const batch = getActiveBatch();
    if (!batch || !batch.buyers[buyerName]) return;

    const item = batch.buyers[buyerName].items[index];
    if (!item) return;

    if (confirm(`Remove '${item.card}' from ${buyerName}'s cart?`)) {
        batch.buyers[buyerName].items.splice(index, 1);
        saveData();
        renderDashboard();
    }
}

function clearBuyer(buyerName) {
    if (confirm(`Clear all items for ${buyerName}?`)) {
        const batch = getActiveBatch();
        if (batch && batch.buyers[buyerName]) {
            delete batch.buyers[buyerName];
            saveData();
            renderDashboard();
        }
    }
}

function setStatus(buyerName, newStatus) {
    const batch = getActiveBatch();
    if (batch && batch.buyers[buyerName]) {
        batch.buyers[buyerName].status = newStatus;
        saveData();
        renderDashboard();
    }
}

// ── Message Templates ────────────────────────────────────────
function buildItemsList(buyerName) {
    const batch = getActiveBatch();
    if (!batch || !batch.buyers[buyerName]) return { itemsText: '', total: 0 };

    const buyerInfo = batch.buyers[buyerName];
    let itemsText = '';
    let total = 0;

    buyerInfo.items.forEach(item => {
        itemsText += `[${item.card}] - ₱${item.price}\n`;
        total += item.price;
    });

    return { itemsText, total };
}

function copyInvoice(buyerName) {
    const { itemsText, total } = buildItemsList(buyerName);
    if (!itemsText) return;

    const message = `Hi bro, congrats on winning the bidding!

Item(s):
${itemsText}
Total: ₱${total} + SF
********
LBC Rates:

+₱69 luzon
+₱84 outside Luzon
********

GCash:

09661404299
NOEMI ANTONIO I GOLLA`;

    copyToClipboard(message, `Invoice copied for ${buyerName}!`);
}

function copyReminder(buyerName) {
    const { itemsText, total } = buildItemsList(buyerName);
    if (!itemsText) return;

    const message = `Hi bro! Friendly reminder 😊

You won these items:
${itemsText}
Total: ₱${total} + SF

Kindly settle payment to reserve your cards. Thank you!

GCash:
09661404299
NOEMI ANTONIO I GOLLA`;

    copyToClipboard(message, `Reminder copied for ${buyerName}!`);
}

function copyTracking(buyerName) {
    const trackingNo = prompt(`Enter LBC tracking number for ${buyerName}:`);
    if (!trackingNo || !trackingNo.trim()) return;

    const { itemsText, total } = buildItemsList(buyerName);
    if (!itemsText) return;

    const message = `Hi bro! Your cards have been shipped! 📦

Item(s):
${itemsText}
Total: ₱${total}

LBC Tracking #: ${trackingNo.trim()}

Thank you and enjoy your cards! 🔥`;

    copyToClipboard(message, `Tracking message copied for ${buyerName}!`);
}

function copyToClipboard(message, toastMsg) {
    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(message).then(() => {
            showToast(toastMsg);
        }).catch(err => {
            console.error('Failed to copy via navigator', err);
            fallbackCopyUI(message);
        });
    } else {
        fallbackCopyUI(message);
    }
}

function fallbackCopyUI(msg) {
    const textArea = document.createElement("textarea");
    textArea.value = msg;
    textArea.style.position = "fixed";
    textArea.style.top = "-9999px";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try {
        document.execCommand('copy');
        showToast("Message copied (fallback mechanism)!");
    } catch (err) {
        alert("Clipboard API not supported. Could not copy auto. Please copy manually.");
    }
    document.body.removeChild(textArea);
}

function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.remove('hidden');
    toast.classList.add('show');

    setTimeout(() => {
        toast.classList.remove('show');
    }, 3000);
}

// ── Export CSV ────────────────────────────────────────────────
if (exportCsvBtn) {
    exportCsvBtn.addEventListener('click', exportCSV);
}

function exportCSV() {
    const batch = getActiveBatch();
    if (!batch || !batch.buyers || Object.keys(batch.buyers).length === 0) {
        showToast('No data to export in this batch.');
        return;
    }

    let csv = 'Buyer Name,Card,Price,Status\n';

    Object.keys(batch.buyers).forEach(buyerName => {
        const info = batch.buyers[buyerName];
        const status = STATUS_LABELS[info.status] || 'Pending';
        if (info.items && info.items.length > 0) {
            info.items.forEach(item => {
                const safeName = `"${buyerName.replace(/"/g, '""')}"`;
                const safeCard = `"${(item.card || '').replace(/"/g, '""')}"`;
                csv += `${safeName},${safeCard},${item.price},${status}\n`;
            });
        }
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${batch.name.replace(/[^a-zA-Z0-9]/g, '_')}_export.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('CSV exported!');
}

// ── Escape HTML ──────────────────────────────────────────────
function escapeHtml(unsafe) {
    if (unsafe == null) return '';
    return String(unsafe)
         .replace(/&/g, "&amp;")
         .replace(/</g, "&lt;")
         .replace(/>/g, "&gt;")
         .replace(/"/g, "&quot;")
         .replace(/'/g, "&#039;");
}

// ── Render Batch Select ──────────────────────────────────────
function renderBatchSelect() {
    if (!batchSelect) return;
    batchSelect.innerHTML = '';

    if (!appData || !appData.batches) return;

    const sortedBatches = Object.values(appData.batches).sort((a, b) => b.createdAt - a.createdAt);

    sortedBatches.forEach(batch => {
        const option = document.createElement('option');
        option.value = batch.id;
        option.textContent = batch.name;
        if (batch.id === appData.activeBatchId) {
            option.selected = true;
        }
        batchSelect.appendChild(option);
    });
}

// ── Render Dashboard ─────────────────────────────────────────
function renderDashboard() {
    if (!buyersContainer) return;
    buyersContainer.innerHTML = '';

    const batch = getActiveBatch();

    if (currentBatchNameLabel) {
        currentBatchNameLabel.textContent = batch ? batch.name : 'Unknown';
    }

    // Status counts and total revenue
    const counts = { pending: 0, invoiced: 0, paid: 0, shipped: 0 };
    let totalRevenue = 0;
    let collectedRevenue = 0;

    if (!batch || !batch.buyers || Object.keys(batch.buyers).length === 0) {
        buyersContainer.innerHTML = '<div class="empty-state">No bids logged in this batch yet. Start adding items!</div>';
        updateStatsBar(counts, totalRevenue, collectedRevenue);
        return;
    }

    // Compute counts and total revenue from ALL buyers (not filtered)
    Object.values(batch.buyers).forEach(info => {
        const st = info.status || 'pending';
        if (counts[st] !== undefined) counts[st]++;
        
        if (Array.isArray(info.items)) {
            info.items.forEach(item => {
                const itemPrice = typeof item.price === 'number' ? item.price : 0;
                totalRevenue += itemPrice;
                if (st === 'paid' || st === 'shipped') {
                    collectedRevenue += itemPrice;
                }
            });
        }
    });

    // Search filter
    const searchTerm = searchInput ? searchInput.value.trim().toLowerCase() : '';

    let buyerNames = Object.keys(batch.buyers);
    if (searchTerm) {
        buyerNames = buyerNames.filter(name => name.toLowerCase().includes(searchTerm));
    }

    if (buyerNames.length === 0) {
        buyersContainer.innerHTML = '<div class="empty-state">No buyers match your search.</div>';
        updateStatsBar(counts, totalRevenue, collectedRevenue);
        return;
    }

    buyerNames.forEach(buyerName => {
        const buyerInfo = batch.buyers[buyerName];
        const status = buyerInfo.status || 'pending';
        let total = 0;

        const cardDiv = document.createElement('div');
        cardDiv.className = `buyer-card status-${status}`;

        const safeBuyerName = escapeHtml(buyerName);
        const escapedAttributeValue = safeBuyerName.replace(/"/g, '&quot;');

        // ── Header with status dropdown ──
        const header = document.createElement('div');
        header.className = 'buyer-header';

        let statusOptions = '';
        STATUSES.forEach(s => {
            const selected = s === status ? 'selected' : '';
            statusOptions += `<option value="${s}" ${selected}>${STATUS_ICONS[s]} ${STATUS_LABELS[s]}</option>`;
        });

        header.innerHTML = `
            <div class="buyer-title-group">
                <span class="buyer-name">${safeBuyerName}</span>
                <select class="status-select" data-buyer="${escapedAttributeValue}">
                    ${statusOptions}
                </select>
            </div>
            <span style="font-size:0.8rem;color:var(--text-muted)">${buyerInfo.items.length} item(s)</span>
        `;

        // ── Items list ──
        const itemsList = document.createElement('ul');
        itemsList.className = 'buyer-items';

        if (Array.isArray(buyerInfo.items)) {
            buyerInfo.items.forEach((item, index) => {
                const itemPrice = typeof item.price === 'number' ? item.price : 0;
                total += itemPrice;
                const li = document.createElement('li');
                li.className = 'item-row';
                const safeCardName = escapeHtml(item.card);
                li.innerHTML = `
                    <div class="item-info">
                        <span class="item-name">${safeCardName}</span>
                        <span class="item-price">₱${itemPrice}</span>
                    </div>
                    <div class="item-row-actions">
                        <button class="edit-item-btn icon-btn" data-buyer="${escapedAttributeValue}" data-index="${index}" title="Edit Item">✎</button>
                        <button class="delete-item-btn icon-btn danger" data-buyer="${escapedAttributeValue}" data-index="${index}" title="Remove Item">×</button>
                    </div>
                `;
                itemsList.appendChild(li);
            });
        }

        // ── Total ──
        const totalDiv = document.createElement('div');
        totalDiv.className = 'buyer-total';
        const statusColorVar = status === 'paid' || status === 'shipped' ? 'var(--success-color)' : 'var(--primary-color)';
        totalDiv.innerHTML = `<span>Total:</span> <span style="color:${statusColorVar}">₱${total}</span>`;

        // ── Actions: message template buttons ──
        const actionsDiv = document.createElement('div');
        actionsDiv.className = 'buyer-actions';

        actionsDiv.innerHTML = `
            <button class="copy-invoice-btn msg-btn" data-buyer="${escapedAttributeValue}" title="Copy invoice message">
                📩 Invoice
            </button>
            <button class="copy-reminder-btn msg-btn secondary" data-buyer="${escapedAttributeValue}" title="Copy reminder message">
                🔔 Remind
            </button>
            <button class="copy-tracking-btn msg-btn secondary" data-buyer="${escapedAttributeValue}" title="Copy tracking message">
                📦 Track
            </button>
            <button class="clear-buyer-btn danger outline icon-btn-text" data-buyer="${escapedAttributeValue}" title="Remove this buyer">
                🗑
            </button>
        `;

        cardDiv.appendChild(header);
        cardDiv.appendChild(itemsList);
        cardDiv.appendChild(totalDiv);
        cardDiv.appendChild(actionsDiv);

        buyersContainer.appendChild(cardDiv);
    });

    updateStatsBar(counts, totalRevenue, collectedRevenue);
}

function updateStatsBar(counts, totalRevenue = 0, collectedRevenue = 0) {
    if (statsPending) statsPending.textContent = `⏳ ${counts.pending}`;
    if (statsInvoiced) statsInvoiced.textContent = `📩 ${counts.invoiced}`;
    if (statsPaid) statsPaid.textContent = `✅ ${counts.paid}`;
    if (statsShipped) statsShipped.textContent = `📦 ${counts.shipped}`;
    if (statsRevenue) statsRevenue.textContent = `💰 ₱${totalRevenue.toLocaleString()}`;
    if (statsCollected) statsCollected.textContent = `💳 ₱${collectedRevenue.toLocaleString()}`;
}

// ── Render Buyer Names Datalist ──────────────────────────────
function renderBuyerNamesList() {
    if (!buyerNamesList || !appData || !appData.knownBuyers) return;

    buyerNamesList.innerHTML = '';
    const sortedBuyers = [...appData.knownBuyers].sort((a, b) => a.localeCompare(b));
    sortedBuyers.forEach(buyer => {
        const option = document.createElement('option');
        option.value = buyer;
        buyerNamesList.appendChild(option);
    });
}

// ── Quick Paste Parser ───────────────────────────────────────
if (quickPasteInput) {
    quickPasteInput.addEventListener('input', (e) => {
        const text = e.target.value.trim();
        if (!text) return;

        const lines = text.split('\n').map(l => l.trim()).filter(l => l);

        if (lines.length >= 2) {
            let possiblePriceIndex = -1;
            for (let i = 0; i < lines.length; i++) {
                if (/^\d+$/.test(lines[i].replace(/,/g, ''))) {
                    possiblePriceIndex = i;
                    break;
                }
            }

            if (possiblePriceIndex !== -1) {
                const priceMatch = parseInt(lines[possiblePriceIndex].replace(/,/g, ''), 10);

                let nameLines = [...lines];
                nameLines.splice(possiblePriceIndex, 1);
                const nameMatch = nameLines.join(' ');

                buyerNameInput.value = nameMatch;
                bidAmountInput.value = priceMatch;

                quickPasteInput.value = '';
                cardDetailsInput.focus();
            }
        }
    });
}

// ── Initialize ───────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    loadData();
});
