const form = document.getElementById('registerForm');
const addressInput = form.elements['address'];
const addressCount = document.getElementById('addressCount');
const registerSection = document.getElementById('register');

const checks = {
    name() {
        const value = form.elements['name'].value.trim();

        if (value.length < 3 || value.length > 50) {
            return 'Name must contain 3 to 50 characters.';
        }
        if (!/^[A-Za-z][A-Za-z .'-]*$/.test(value)) {
            return 'Name can only contain letters, spaces and . \' -';
        }
        return '';
    },

    email() {
        const value = form.elements['email'].value.trim();
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? '' : 'Please enter a valid email address.';
    },

    phone() {
        const value = form.elements['phone'].value.trim();
        return /^[6-9]\d{9}$/.test(value) ? '' : 'Please enter a valid 10-digit mobile number.';
    },

    gender() {
        return form.elements['gender'].value ? '' : 'Please select your gender.';
    },

    department() {
        return form.elements['department'].value ? '' : 'Please select a valid department.';
    },

    year() {
        return form.elements['year'].value ? '' : 'Please select your year of study.';
    },

    interests() {
        const selected = form.querySelectorAll('input[name="interests"]:checked');
        return selected.length > 0 ? '' : 'Choose at least one area of interest.';
    },

    address() {
        const length = form.elements['address'].value.trim().length;
        return length >= 10 && length <= 200 ? '' : 'Address must contain 10 to 200 characters.';
    },

    agree() {
        return form.elements['agree'].checked ? '' : 'You must accept the terms to continue.';
    }
};

function showError(field, message) {
    const errorBox = form.querySelector('[data-error-for="' + field + '"]');
    const inputs = form.querySelectorAll('[name="' + field + '"]');

    errorBox.textContent = message;
    inputs.forEach(input => input.classList.toggle('is-invalid', message !== ''));
}

function validateField(field) {
    const message = checks[field]();
    showError(field, message);
    return message === '';
}

function updateAddressCount() {
    addressCount.textContent = addressInput.value.length + ' / 200';
}

['name', 'email', 'phone', 'address'].forEach(field => {
    form.elements[field].addEventListener('blur', () => validateField(field));
});

['department', 'year', 'agree'].forEach(field => {
    form.elements[field].addEventListener('change', () => validateField(field));
});

['gender', 'interests'].forEach(field => {
    form.querySelectorAll('input[name="' + field + '"]').forEach(input => {
        input.addEventListener('change', () => validateField(field));
    });
});

form.elements['phone'].addEventListener('input', event => {
    event.target.value = event.target.value.replace(/\D/g, '');
});

addressInput.addEventListener('input', updateAddressCount);

form.addEventListener('submit', event => {
    const invalidFields = Object.keys(checks).filter(field => !validateField(field));

    if (invalidFields.length > 0) {
        event.preventDefault();
        form.querySelector('[name="' + invalidFields[0] + '"]').focus();
    }
});

updateAddressCount();

if (registerSection.dataset.hasErrors === 'true') {
    registerSection.scrollIntoView();
}
