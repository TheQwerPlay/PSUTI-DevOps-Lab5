const API_BASE = '/api/v1';

// Состояние приложения
let currentEventId = null;

// Инициализация
document.addEventListener('DOMContentLoaded', () => {
    setupNavigation();
    loadEvents();
});

// Навигация между вкладками
function setupNavigation() {
    document.getElementById('show-events').addEventListener('click', () => {
        showSection('events');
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

// Загрузка событий
async function loadEvents() {
    const loadingEl = document.getElementById('events-loading');
    const listEl = document.getElementById('events-list');
    
    loadingEl.classList.remove('hidden');
    listEl.innerHTML = '';
    
    try {
        const response = await fetch(`${API_BASE}/events?status=published&page=1&page_size=50&sort=starts_at`);
        if (!response.ok) throw new Error('Ошибка загрузки событий');
        
        const data = await response.json();
        displayEvents(data.data || []);
    } catch (error) {
        showNotification('Не удалось загрузить события', 'error');
        console.error(error);
    } finally {
        loadingEl.classList.add('hidden');
    }
}

function displayEvents(events) {
    const listEl = document.getElementById('events-list');
    
    if (events.length === 0) {
        listEl.innerHTML = '<p class="loading">События не найдены</p>';
        return;
    }
    
    events.forEach(event => {
        const card = createEventCard(event);
        listEl.appendChild(card);
    });
}

function createEventCard(event) {
    const card = document.createElement('div');
    card.className = 'card';
    
    const startDate = new Date(event.starts_at).toLocaleString('ru-RU', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
    
    card.innerHTML = `
        <h3>${escapeHtml(event.title)}</h3>
        <p class="card-info">📅 ${startDate}</p>
        <p class="card-info">🎭 ${escapeHtml(event.genre_code || 'Не указано')}</p>
        ${event.venue ? `<p class="card-info">📍 ${escapeHtml(event.venue.name)}</p>` : ''}
        <p class="card-price">${event.price_rub} ₽</p>
        <button class="btn-primary" onclick="openBookingModal('${event.id}', '${escapeHtml(event.title)}', '${startDate}', ${event.price_rub})">
            Забронировать
        </button>
    `;
    
    return card;
}

// Модальное окно бронирования
function openBookingModal(eventId, title, date, price) {
    currentEventId = eventId;
    document.getElementById('modal-event-title').textContent = title;
    document.getElementById('modal-event-info').textContent = `${date} • ${price} ₽ за билет`;
    document.getElementById('ticket-quantity').value = 1;
    document.getElementById('booking-modal').classList.remove('hidden');
}

document.getElementById('cancel-booking').addEventListener('click', () => {
    document.getElementById('booking-modal').classList.add('hidden');
    currentEventId = null;
});

document.getElementById('confirm-booking').addEventListener('click', async () => {
    const quantity = parseInt(document.getElementById('ticket-quantity').value);
    
    if (quantity < 1 || quantity > 10) {
        showNotification('Количество билетов должно быть от 1 до 10', 'error');
        return;
    }
    
    await createReservation(currentEventId, quantity);
    document.getElementById('booking-modal').classList.add('hidden');
    currentEventId = null;
});

// Создание бронирования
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
    } catch (error) {
        showNotification(error.message, 'error');
        console.error(error);
    }
}

// Загрузка бронирований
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
        showNotification('Не удалось загрузить бронирования', 'error');
        console.error(error);
    } finally {
        loadingEl.classList.add('hidden');
    }
}

function displayReservations(reservations) {
    const listEl = document.getElementById('reservations-list');
    
    if (reservations.length === 0) {
        listEl.innerHTML = '<p class="loading">У вас пока нет бронирований</p>';
        return;
    }
    
    reservations.forEach(reservation => {
        const item = createReservationItem(reservation);
        listEl.appendChild(item);
    });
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
            <p>📅 Забронировано: ${bookedDate}</p>
            <p>🎫 Количество: ${reservation.quantity} билет(ов)</p>
            <p>💰 Сумма: ${reservation.total_price_rub} ₽</p>
            <span class="status-badge ${statusClass}">${statusText}</span>
        </div>
        ${reservation.status === 'confirmed' ? `
            <button class="btn-danger" onclick="cancelReservation('${reservation.id}')">
                Отменить
            </button>
        ` : ''}
    `;
    
    return item;
}

// Отмена бронирования
async function cancelReservation(reservationId) {
    if (!confirm('Вы уверены, что хотите отменить бронирование?')) {
        return;
    }
    
    try {
        const response = await fetch(`${API_BASE}/reservations/${reservationId}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                status: 'cancelled'
            })
        });
        
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'Ошибка отмены бронирования');
        }
        
        showNotification('Бронирование отменено');
        loadReservations(); // Перезагружаем список
    } catch (error) {
        showNotification(error.message, 'error');
        console.error(error);
    }
}

// Утилиты
function generateIdempotencyKey() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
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
    const notification = document.getElementById('notification');
    notification.textContent = message;
    notification.className = `notification ${type}`;
    notification.classList.remove('hidden');
    
    setTimeout(() => {
        notification.classList.add('hidden');
    }, 3000);
}