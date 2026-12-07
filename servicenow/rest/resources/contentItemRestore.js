// Nimbus REST resource: POST /v1/content/items/{id}/restore (a retired library file or custom step comes back). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentItemRestore', request, response);
})(request, response);
