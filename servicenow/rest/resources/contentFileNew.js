// Nimbus REST resource: POST /v1/content/files (Content new file). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentFileNew', request, response);
})(request, response);
