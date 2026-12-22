// lightning/navigation stub that records where components navigate
const Navigate = Symbol('Navigate');
const GenerateUrl = Symbol('GenerateUrl');
const navigateMock = jest.fn();

const NavigationMixin = (Base) =>
    class extends Base {
        [Navigate](pageReference) {
            navigateMock(pageReference);
        }
        [GenerateUrl]() {
            return Promise.resolve('https://example.com');
        }
    };
NavigationMixin.Navigate = Navigate;
NavigationMixin.GenerateUrl = GenerateUrl;

module.exports = { NavigationMixin, navigateMock, CurrentPageReference: jest.fn() };
