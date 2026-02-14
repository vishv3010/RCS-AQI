const token = "7a53d6ef12494fee5eb3be2ca8e67f98d106c156";
let currentCity = "here";

// --- SEARCH & AUTOCOMPLETE ---
const searchInput = document.getElementById("search-input") || document.getElementById("city-input");
const suggestionsList = document.getElementById("search-suggestions");
let debounceTimer;

// Event Listeners
document.getElementById("search-form").addEventListener("submit", function (e) {
    e.preventDefault();
    const city = searchInput.value.trim();
    if (city) {
        fetchData(city);
        suggestionsList.classList.add("hidden");
    }
});

// Autocomplete Input
searchInput.addEventListener("input", function () {
    const query = this.value.trim();
    clearTimeout(debounceTimer);

    if (query.length < 3) {
        suggestionsList.classList.add("hidden");
        return;
    }

    debounceTimer = setTimeout(() => {
        fetchSuggestions(query);
    }, 300); // 300ms debounce
});

// Hide suggestions when clicking outside
document.addEventListener("click", function (e) {
    if (!searchInput.contains(e.target) && !suggestionsList.contains(e.target)) {
        suggestionsList.classList.add("hidden");
    }
});

// Geolocation Button
document.getElementById("locate-btn").addEventListener("click", function () {
    if (navigator.geolocation) {
        // Visual feedback
        this.innerHTML = "⏳";

        navigator.geolocation.getCurrentPosition(
            (position) => {
                const lat = position.coords.latitude;
                const lon = position.coords.longitude;
                // WAQI format: feed/geo:lat;lon/
                fetchData(`geo:${lat};${lon}`);
                this.innerHTML = "📍"; // Reset icon
                searchInput.value = ""; // Clear search
            },
            (error) => {
                console.error("Geolocation Error:", error);
                alert("Could not get your location. Please ensure location services are enabled.");
                this.innerHTML = "📍";
            }
        );
    } else {
        alert("Geolocation is not supported by your browser.");
    }
});


// --- API FUNCTIONS ---

async function fetchSuggestions(query) {
    const searchUrl = `https://api.waqi.info/search/?keyword=${query}&token=${token}`;

    try {
        const response = await fetch(searchUrl);
        const data = await response.json();

        if (data.status === "ok") {
            renderSuggestions(data.data);
        }
    } catch (error) {
        console.error("Search Error:", error);
    }
}

function renderSuggestions(stations) {
    suggestionsList.innerHTML = "";

    if (!stations || stations.length === 0) {
        suggestionsList.classList.add("hidden");
        return;
    }

    stations.forEach(item => {
        const li = document.createElement("li");
        // WAQI Search API returns { uid:..., station: { name: "..." } }
        // Fallback to item.name if structure differs
        const stationName = item.station ? item.station.name : item.name;

        li.textContent = stationName;
        li.addEventListener("click", () => {
            searchInput.value = stationName;
            suggestionsList.classList.add("hidden");
            // Use uid for precise fetch if available
            if (item.uid) {
                fetchData(`@${item.uid}`);
            } else {
                fetchData(stationName);
            }
        });
        suggestionsList.appendChild(li);
    });

    suggestionsList.classList.remove("hidden");
}

async function fetchData(identifier = "here") {
    // identifier can be 'here', 'London', 'geo:lat;lon', or '@uid'
    const apiUrl = `https://api.waqi.info/feed/${identifier}/?token=${token}`;

    // UI Loading State with visual feedback
    const locElem = document.getElementById("location");
    const statusElem = document.getElementById("aqi-status");
    const circle = document.querySelector(".aqi-circle");
    if (circle) circle.classList.remove("glowing");

    if (locElem) locElem.innerHTML = '<span style="opacity:0.5">Analyzing atmosphere...</span>';
    if (statusElem) statusElem.textContent = "Loading...";

    try {
        const response = await fetch(apiUrl);
        const data = await response.json();

        if (data.status === "ok") {
            currentCity = identifier;
            updateUI(data.data);
        } else {
            console.error("API Error:", data.data);
            if (locElem) locElem.textContent = "Location not found";
            document.getElementById("timestamp").textContent = "Please try again.";
            document.getElementById("aqi-value").textContent = "--";
            if (statusElem) statusElem.textContent = "Unknown";
        }
    } catch (error) {
        console.error("Fetch Error:", error);
        if (locElem) locElem.textContent = "Network error";
    }
}

function updateUI(data) {
    const locationElement = document.getElementById("location");
    // City name often includes station config, so we might clean it
    // But data.city.name is usually the best display name
    locationElement.textContent = data.city.name;

    const date = new Date(data.time.iso);
    document.getElementById("timestamp").textContent = `Last Updated: ${date.toLocaleString()}`;

    // AQI Data
    const aqi = data.aqi;
    const aqiValueElement = document.getElementById("aqi-value");
    const aqiStatusElement = document.getElementById("aqi-status");
    const aqiCircle = document.querySelector(".aqi-circle");

    // Determine Color and Status first
    const status = getAQIStatus(aqi);

    // Update Text and Colors
    aqiStatusElement.textContent = status.label;
    aqiStatusElement.style.color = status.color;
    aqiCircle.style.color = status.color;

    // Add Glow Effect after small delay for drama
    setTimeout(() => {
        if (aqiCircle) aqiCircle.classList.add("glowing");
    }, 100);

    // Animate Number Count Up
    animateValue(aqiValueElement, 0, parseInt(aqi) || 0, 1000);

    // Update Health Advice
    updateHealthAdvice(aqi);

    // Metrics
    setMetric("pm25", data.iaqi.pm25?.v);
    setMetric("pm10", data.iaqi.pm10?.v);
    setMetric("temp", data.iaqi.t?.v ? `${data.iaqi.t.v}°C` : "--");
    setMetric("humidity", data.iaqi.h?.v ? `${data.iaqi.h.v}%` : "--");
    setMetric("wind", data.iaqi.w?.v ? `${data.iaqi.w.v} m/s` : "--");
    setMetric("no2", data.iaqi.no2?.v);

    // Update Forecast
    if (data.forecast && data.forecast.daily && data.forecast.daily.pm25) {
        updateForecast(data.forecast.daily.pm25);
    } else {
        const grid = document.getElementById("forecast-grid");
        if (grid) grid.innerHTML = "<p>Forecast unavailable.</p>";
    }
}

// Number Counting Animation
function animateValue(obj, start, end, duration) {
    if (!obj) return;
    if (isNaN(end)) {
        obj.textContent = "--";
        return;
    }
    let startTimestamp = null;
    const step = (timestamp) => {
        if (!startTimestamp) startTimestamp = timestamp;
        const progress = Math.min((timestamp - startTimestamp) / duration, 1);
        obj.textContent = Math.floor(progress * (end - start) + start);
        if (progress < 1) {
            window.requestAnimationFrame(step);
        }
    };
    window.requestAnimationFrame(step);
}

function updateHealthAdvice(aqi) {
    const adviceElement = document.getElementById("health-advice");
    let advice = "";

    const val = parseInt(aqi);
    if (isNaN(val)) {
        adviceElement.textContent = "--";
        return;
    }

    if (val <= 50) {
        advice = "Air quality is good. Perfect for outdoor activities!";
    } else if (val <= 100) {
        advice = "Air quality is acceptable. Sensitive individuals should consider limiting prolonged outdoor exertion.";
    } else if (val <= 150) {
        advice = "Members of sensitive groups may experience health effects. General public is less likely to be affected.";
    } else if (val <= 200) {
        advice = "Health Alert: Everyone may begin to experience health effects. Avoid prolonged outdoor exertion.";
    } else if (val <= 300) {
        advice = "Health Warning: Emergency conditions. The entire population is more likely to be affected. Avoid all outdoor exertion.";
    } else {
        advice = "Hazardous Alert: Everyone may experience serious health effects. Stay indoors and avoid all outdoor activities.";
    }
    adviceElement.textContent = advice;
}

function updateForecast(forecastData) {
    const grid = document.getElementById("forecast-grid");
    if (!grid) return;
    grid.innerHTML = "";

    const nextDays = forecastData.slice(0, 4);

    nextDays.forEach((day, index) => {
        const date = new Date(day.day);
        if (isNaN(date.getTime())) return;

        const dayName = date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
        const avgAQI = day.avg;
        const status = getAQIStatus(avgAQI);

        const isDark = (status.label.includes("Unhealthy") || status.label.includes("Hazardous"));
        const labelColor = isDark ? "#fff" : "#333";

        const card = document.createElement("div");
        card.className = "forecast-card";
        card.style.animation = `fadeInUp 0.5s ease-out ${0.5 + (index * 0.1)}s both`;

        card.innerHTML = `
            <div class="forecast-date">${dayName}</div>
            <div class="forecast-val" style="color: ${status.color}">${avgAQI}</div>
            <div class="forecast-label" style="background-color: ${status.color}; color: ${labelColor};">${status.label}</div>
        `;
        grid.appendChild(card);
    });
}

function setMetric(id, value) {
    const element = document.getElementById(id);
    if (element) {
        element.textContent = value !== undefined ? value : "--";
    }
}

function getAQIStatus(aqiRaw) {
    const aqi = parseInt(aqiRaw);
    if (isNaN(aqi)) return { label: "Unknown", color: "#cccccc" };

    if (aqi <= 50) return { label: "Good", color: "#009966" };
    if (aqi <= 100) return { label: "Moderate", color: "#ffde33" };
    if (aqi <= 150) return { label: "Unhealthy (Sensitive)", color: "#ff9933" };
    if (aqi <= 200) return { label: "Unhealthy", color: "#cc0033" };
    if (aqi <= 300) return { label: "Very Unhealthy", color: "#660099" };
    return { label: "Hazardous", color: "#7e0023" };
}

// Fetch data on load
fetchData();

// Refresh every 10 minutes
setInterval(() => fetchData(currentCity), 10 * 60 * 1000);
