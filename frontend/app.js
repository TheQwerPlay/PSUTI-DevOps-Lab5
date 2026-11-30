const API_BASE = '/api/v1';

let currentEventId = null;
let currentEventAvailable = 0;

document.addEventListener('DOMContentLoaded', () => {
    setupNavigation();
    loadEvents();
});

function setupNavigation() {
    document.getElementById('show-events').addEventListener('click', () => {
        showSection('events');
        loadEvents(); // всегда актуальные остатки
    });
    document.getElementById('show-reservations').addEventListener('click', () => {
        showSection('reservations');
        loadReservations();
    });
}

function showSection(section) {
    document.getElementById('events-section').classList.toggle('hidden', section !== 'events');
    document.getElementById('reservations-section').classList.toggle('hidden', section !== 'reservations');
    document.getElementById('show-events').classList.toggle('active', section === 'events');
    document.getElementById('show-reservations').classList.toggle('active', section === 'reservations');
}

// ---------- СОБЫТИЯ ----------
async function loadEvents() {
    const loadingEl = document.getElementById('events-loading');
    const listEl = document.getElementById('events-list');
    loadingEl.classList.remove('hidden');
    listEl.innerHTML = '';
    try {
        const response = await fetch(`${API_BASE}/events?status=published&page=1&page_size=50&sort=starts_at&include=venue`);
        if (!response.ok) throw new Error('Ошибка загрузки событий');
        const data = await response.json();
        displayEvents(data.data || []);
    } catch (error) {
        showNotification('Не удалось загрузить события: ' + error.message, 'error');
    } finally {
        loadingEl.classList.add('hidden');
    }
}

function displayEvents(events) {
    const listEl = document.getElementById('events-list');
    if (!events.length) {
        listEl.innerHTML = '<p class="loading">События не найдены</p>';
        return;
    }
    events.forEach(event => listEl.appendChild(createEventCard(event)));
}

function createEventCard(event) {
    const card = document.createElement('div');
    card.className = 'card';
    const avail = event.available_tickets ?? 0;
    const startDate = new Date(event.starts_at).toLocaleString('ru-RU', {
        day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
    const soldOut = avail <= 0;
    card.innerHTML = `
        <h3>${escapeHtml(event.title)}</h3>
        <p class="card-info">📅 ${startDate}</p>
        <p class="card-info">🎭 ${escapeHtml(event.genre_code || '—')}</p>
        ${event.venue ? `<p class="card-info">📍 ${escapeHtml(event.venue.name)}</p>` : ''}
        <p class="card-price">${event.price_rub} ₽</p>
        <p class="card-info">🎫 Свободно билетов: <strong>${avail}</strong> из ${event.ticket_quota}</p>
        <button class="btn-primary" ${soldOut ? 'disabled' : ''}
                data-id="${event.id}" data-title="${escapeHtml(event.title)}"
                data-date="${startDate}" data-price="${event.price_rub}" data-avail="${avail}">
            ${soldOut ? 'Нет билетов' : 'Забронировать'}
        </button>
    `;
    const btn = card.querySelector('button');
    if (!soldOut) {
        btn.addEventListener('click', () => {
            openBookingModal(btn.dataset.id, btn.dataset.title, btn.dataset.date, btn.dataset.price, Number(btn.dataset.avail));
        });
    }
    return card;
}

// ---------- МОДАЛКА ----------
function openBookingModal(eventId, title, date, price, avail) {
    currentEventId = eventId;
    currentEventAvailable = avail;
    document.getElementById('modal-event-title').textContent = title;
    document.getElementById('modal-event-info').textContent = `${date} • ${price} ₽ за билет`;
    document.getElementById('modal-event-avail').textContent = `Доступно для брони: ${avail} шт.`;
    const qty = document.getElementById('ticket-quantity');
    qty.max = avail;
    qty.value = Math.min(1, avail);
    document.getElementById('booking-modal').classList.remove('hidden');
}

document.getElementById('cancel-booking').addEventListener('click', () => {
    document.getElementById('booking-modal').classList.add('hidden');
    currentEventId = null;
});

document.getElementById('confirm-booking').addEventListener('click', async () => {
    const qty = parseInt(document.getElementById('ticket-quantity').value, 10);
    if (isNaN(qty) || qty < 1) {
        showNotification('Укажите количество билетов', 'error'); return;
    }
    if (qty > currentEventAvailable) {
        showNotification(`Доступно только ${currentEventAvailable} билет(ов)`, 'error'); return;
    }
    await createReservation(currentEventId, qty);
    document.getElementById('booking-modal').classList.add('hidden');
    currentEventId = null;
});

// ---------- БРОНИРОВАНИЕ ----------
async function createReservation(eventId, quantity) {
    const idempotencyKey = generateIdempotencyKey();
    
    try {
        const response = await fetch(`${API_BASE}/reservations`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Idempotency-Key': idempotencyKey
            },
            body: JSON.stringify({
                event_id: eventId,
                quantity: quantity
            })
        });
        
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'Ошибка бронирования');
        }
        
        showNotification(`Успешно забронировано ${quantity} билет(ов)!`);
        
        // Автоматически переключаемся на вкладку "Мои бронирования"
        showSection('reservations');
        await loadReservations();
        
    } catch (error) {
        showNotification(error.message, 'error');
        console.error(error);
    }
}

// ---------- МОИ БРОНИРОВАНИЯ ----------
async function loadReservations() {
    const loadingEl = document.getElementById('reservations-loading');
    const listEl = document.getElementById('reservations-list');
    loadingEl.classList.remove('hidden');
    listEl.innerHTML = '';
    try {
        const response = await fetch(`${API_BASE}/reservations?page=1&page_size=50&sort=-created_at`);
        if (!response.ok) throw new Error('Ошибка загрузки бронирований');
        const data = await response.json();
        displayReservations(data.data || []);
    } catch (error) {
        showNotification('Не удалось загрузить бронирования: ' + error.message, 'error');
    } finally {
        loadingEl.classList.add('hidden');
    }
}

function displayReservations(reservations) {
    const listEl = document.getElementById('reservations-list');
    if (!reservations.length) {
        listEl.innerHTML = '<p class="loading">У вас пока нет бронирований</p>';
        return;
    }
    reservations.forEach(r => listEl.appendChild(createReservationItem(r)));
}

function createReservationItem(reservation) {
    const item = document.createElement('div');
    item.className = 'reservation-item';
    const bookedDate = new Date(reservation.booked_at).toLocaleString('ru-RU');
    const statusClass = reservation.status === 'confirmed' ? 'status-confirmed' : 'status-cancelled';
    const statusText = reservation.status === 'confirmed' ? 'Подтверждено' : 'Отменено';
    item.innerHTML = `
        <div class="reservation-info">
            <h3>Бронирование #${reservation.id.substring(0, 8)}</h3>
            <p>📅 ${bookedDate}</p>
            <p>🎫 Кол-во: ${reservation.quantity} бил.</p>
            <p>💰 Сумма: ${reservation.total_price_rub} ₽</p>
            <span class="status-badge ${statusClass}">${statusText}</span>
        </div>
        ${reservation.status === 'confirmed'
            ? '<button class="btn-danger">Отменить</button>'
            : ''}
    `;
    const btn = item.querySelector('.btn-danger');
    if (btn) btn.addEventListener('click', () => cancelReservation(reservation.id));
    return item;
}

async function cancelReservation(reservationId) {
    if (!confirm('Отменить бронирование?')) return;
    try {
        const response = await fetch(`${API_BASE}/reservations/${reservationId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'cancelled' })
        });
        if (!response.ok) {
            let msg = 'Ошибка отмены';
            try { const e = await response.json(); msg = e.detail || msg; } catch (_) {}
            throw new Error(msg);
        }
        showNotification('Бронирование отменено');
        loadReservations();
        loadEvents(); // вернуть билеты в остаток
    } catch (error) {
        showNotification(error.message, 'error');
    }
}

// ---------- УТИЛИТЫ ----------
function generateIdempotencyKey() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function showNotification(message, type = 'success') {
    const n = document.getElementById('notification');
    n.textContent = message;
    n.className = `notification ${type}`;
    n.classList.remove('hidden');
    setTimeout(() => n.classList.add('hidden'), 4000);
}
