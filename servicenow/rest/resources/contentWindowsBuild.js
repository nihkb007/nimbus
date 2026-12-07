// Nimbus REST resource: POST /v1/content/windows/build (Build Updated Image). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentWindowsBuild', request, response);
})(request, response);
