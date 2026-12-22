import { createElement } from 'lwc';
import DocumentationViewer from 'c/documentationViewer';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const text = (element, selector) => element.shadowRoot.querySelector(selector)?.textContent;

afterEach(() => {
    while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
    jest.clearAllMocks();
});

async function search(element, value) {
    const input = element.shadowRoot.querySelector('lightning-input');
    input.value = value;
    input.dispatchEvent(new CustomEvent('change'));
    await flush();
}

describe('c-documentation-viewer', () => {
    it('filters sections and shows the first match', async () => {
        const element = createElement('c-documentation-viewer', { is: DocumentationViewer });
        document.body.appendChild(element);
        await search(element, 'Add to Comparison');
        expect(text(element, '.nav-item.active')).toContain('Salary Calculator');
        await search(element, 'zzzz');
        expect(element.shadowRoot.querySelectorAll('.nav-item')).toHaveLength(0);
        expect(text(element, '.nav-empty')).toBe('No matching sections');
    });

    it('switches section on click', async () => {
        const element = createElement('c-documentation-viewer', { is: DocumentationViewer });
        document.body.appendChild(element);
        element.shadowRoot.querySelector('[data-id="architecture"]').click();
        await flush();
        expect(text(element, '.content-title')).toBe('Architecture');
    });
});
