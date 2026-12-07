// Nimbus REST resource: POST /v1/content/windows (Content save Windows image). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentWindowsSave', request, response);
})(request, response);
